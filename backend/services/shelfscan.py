"""Shelf scan pipeline: detect spines in shelf photos, read them, match to editions.

Pipeline: detect (vision) -> crop -> dedupe -> read (vision, parallel) -> lookup -> items.
Original photos are deleted at the end (GDPR minimization); only spine crops are kept.
"""

import base64
import io
import json
import logging
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

from openai import OpenAI
from PIL import Image, ImageFile, ImageOps

from ..config import settings
from ..database import SessionLocal
from ..models import ShelfScanItem, ShelfScanJob
from .enrichment import lookup_isbn

ImageFile.LOAD_TRUNCATED_IMAGES = True
logger = logging.getLogger("uvicorn.error")

DETECT_PROMPT = """This photo shows a bookshelf. Detect every book spine visible.
Return ONLY JSON: {"spines": [{"x": 0.0, "y": 0.0, "w": 0.1, "h": 0.5}], "personal_items_visible": null}
Coordinates normalized 0-1 relative to the image (x,y = top-left of the spine box, w,h = width/height).
CRITICAL rules:
- book spines have VERY different widths: thin ones and wide ones (2-4 times wider); measure each box width precisely from the actual visible vertical edges of each spine;
- do NOT output uniform-width boxes and do NOT tile the shelf into a regular grid;
- one box per physical book: a wide spine is ONE wide box, never two narrow boxes;
- boxes must not overlap; ordered left to right;
- include partial spines at the photo edges;
- measure y/h from the actual top and bottom edges of the books, not the whole photo;
- ignore horizontal stacks, ornaments, frames and non-book objects;
- "personal_items_visible": short description if the photo shows personal items (photo frames with people, documents, screens with private content), else null."""

READ_PROMPT = """This image shows ONE book spine. Read the text printed on it.
Return ONLY JSON: {"title": string|null, "author": string|null, "publisher": string|null}
Read carefully, letter by letter; spine text is often vertical or in capital letters.
Use null for anything not clearly readable. Do not guess or complete from your knowledge of books."""

MAX_EDGE = 2048  # vision input cap; phone photos are ~4000px but spines stay readable


def _client() -> OpenAI:
    return OpenAI(api_key=settings.openai_api_key)


def _b64_image(img: Image.Image) -> str:
    img = img.convert("RGB")
    img.thumbnail((MAX_EDGE, MAX_EDGE))
    buf = io.BytesIO()
    img.save(buf, "JPEG", quality=85)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _vision_json(img: Image.Image, prompt: str, max_tokens: int = 2000) -> dict:
    content = [
        {"type": "text", "text": prompt},
        {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{_b64_image(img)}", "detail": "high"}},
    ]
    try:
        response = _client().chat.completions.create(
            model=settings.openai_vision_model,
            messages=[{"role": "user", "content": content}],
            response_format={"type": "json_object"},
            temperature=0,
            max_tokens=max_tokens,
        )
        return json.loads(response.choices[0].message.content or "{}")
    except Exception as exc:
        logger.error("SHELFSCAN vision error: %s", exc)
        return {}


def detect_spines(img: Image.Image) -> tuple[list[dict], str | None]:
    """Returns (boxes, personal_items_note)."""
    data = _vision_json(img, DETECT_PROMPT, max_tokens=3000)
    spines = data.get("spines") or []
    boxes = []
    for s in spines:
        try:
            box = {k: max(0.0, min(1.0, float(s[k]))) for k in ("x", "y", "w", "h")}
            if box["w"] > 0.005 and box["h"] > 0.02:
                boxes.append(box)
        except (KeyError, TypeError, ValueError):
            continue
    boxes.sort(key=lambda b: b["x"])
    return boxes, data.get("personal_items_visible") or None


def crop_spine(img: Image.Image, box: dict, pad: float = 0.15) -> Image.Image:
    """Crop a spine box with a small horizontal padding."""
    W, H = img.size
    padx = box["w"] * pad
    x0 = max(0.0, box["x"] - padx) * W
    x1 = min(1.0, box["x"] + box["w"] + padx) * W
    y0 = max(0.0, box["y"]) * H
    y1 = min(1.0, box["y"] + box["h"]) * H
    return img.crop((int(x0), int(y0), int(x1), int(y1)))


def ahash(img: Image.Image, size: int = 16) -> int:
    """Average perceptual hash as an int — no external dependency."""
    g = img.convert("L").resize((size, size))
    pixels = list(g.getdata())
    mean = sum(pixels) / len(pixels)
    bits = 0
    for p in pixels:
        bits = (bits << 1) | (1 if p > mean else 0)
    return bits


def hamming(a: int, b: int) -> int:
    return bin(a ^ b).count("1")


def norm_text(s: str | None) -> str:
    if not s:
        return ""
    s = "".join(c for c in unicodedata.normalize("NFD", s.lower()) if unicodedata.category(c) != "Mn")
    return re.sub(r"[^a-z0-9 ]", "", s).strip()


def text_key(reading: dict) -> str:
    return norm_text((reading.get("title") or "") + "|" + (reading.get("author") or ""))


def is_fragment(reading: dict) -> bool:
    """A reading that is clearly partial: no title, or a very short one."""
    title = norm_text(reading.get("title"))
    return not title or len(title) < 5



STOPWORDS = {"della", "dello", "delle", "degli", "nella", "nello", "delle", "sopra", "sotto", "grande", "the", "and"}


def score_reading(reading: dict) -> int:
    return sum(1 for f in ("title", "author", "publisher") if reading.get(f))


def shared_rare_token(t1: str | None, t2: str | None) -> str | None:
    """A rare (long, non-stopword) token shared by two titles — signature of the same spine read twice."""
    a = {w for w in norm_text(t1).split() if len(w) >= 5 and w not in STOPWORDS}
    b = {w for w in norm_text(t2).split() if len(w) >= 5 and w not in STOPWORDS}
    common = a & b
    return sorted(common)[0] if common else None

def boxes_adjacent(a: dict, b: dict) -> bool:
    """Boxes side by side in the same photo (wide spine split artifact)."""
    ax1, ax2 = a["x"], a["x"] + a["w"]
    bx1, bx2 = b["x"], b["x"] + b["w"]
    gap = max(bx1 - ax2, ax1 - bx2, 0)
    if gap > 0.02:
        return False
    ay1, ay2 = a["y"], a["y"] + a["h"]
    by1, by2 = b["y"], b["y"] + b["h"]
    overlap = min(ay2, by2) - max(ay1, by1)
    return overlap > 0.3 * min(a["h"], b["h"])



def title_tokens(s: str | None) -> set:
    return {w for w in norm_text(s).split() if len(w) >= 3}


def title_similarity(read_title: str | None, cand_title: str | None) -> float:
    """Share of the reading's significant tokens present in the candidate title."""
    rt = title_tokens(read_title)
    if not rt:
        return 0.0
    ct = title_tokens(cand_title)
    return len(rt & ct) / len(rt)

def read_spine(crop_path: Path) -> dict:
    img = Image.open(crop_path)
    data = _vision_json(img, READ_PROMPT, max_tokens=200)
    return {
        "title": data.get("title") or None,
        "author": data.get("author") or None,
        "publisher": data.get("publisher") or None,
    }


def process_shelf_scan_job(job_id) -> None:
    db = SessionLocal()
    try:
        job = db.query(ShelfScanJob).filter_by(id=job_id).first()
        if not job:
            return
        workdir = Path(__file__).resolve().parent.parent / "uploads" / "shelfscan" / str(job.id)
        photos_dir = workdir / "photos"
        crops_dir = workdir / "crops"
        crops_dir.mkdir(parents=True, exist_ok=True)

        photo_files = sorted(photos_dir.glob("*.jpg")) if photos_dir.exists() else []
        if not photo_files:
            job.status = "failed"
            job.error = "no photos found"
            db.commit()
            return

        # Phase 1: detect + crop per photo
        candidates = []  # dicts: photo_index, box, crop_img, hash, reading, match
        personal_notes = []
        for photo_index, photo_path in enumerate(photo_files):
            img = Image.open(photo_path)
            img = ImageOps.exif_transpose(img)  # phone photos: honor EXIF orientation
            img.load()
            boxes, note = detect_spines(img)
            if note:
                personal_notes.append({"photo_index": photo_index, "note": note})
            for box in boxes:
                crop = crop_spine(img, box)
                candidates.append({"photo_index": photo_index, "box": box, "crop": crop, "hash": ahash(crop)})

        # Phase 2: pHash dedupe across photos only — keep the larger crop
        dropped = 0
        survivors = []
        for cand in candidates:
            dup = None
            for kept in survivors:
                if kept["photo_index"] != cand["photo_index"] and hamming(kept["hash"], cand["hash"]) <= 12:
                    dup = kept
                    break
            if dup is not None:
                dropped += 1
                if dup["crop"].width * dup["crop"].height < cand["crop"].width * cand["crop"].height:
                    survivors[survivors.index(dup)] = cand
            else:
                survivors.append(cand)

        # Phase 3: parallel spine reading
        with ThreadPoolExecutor(max_workers=8) as pool:
            for i, cand in enumerate(survivors):
                tmp = crops_dir / f"tmp_{i:03d}.jpg"
                cand["crop"].convert("RGB").save(tmp, "JPEG", quality=90)
                cand["tmp"] = tmp
            readings = list(pool.map(read_spine, [c["tmp"] for c in survivors]))
        for cand, reading in zip(survivors, readings):
            cand["reading"] = reading

        # Phase 4: post-read dedupe
        # 4a. intra-photo: merge adjacent boxes when one reading is fragmentary
        removed = set()
        for i, a in enumerate(survivors):
            if i in removed:
                continue
            for j in range(i + 1, len(survivors)):
                if j in removed:
                    continue
                b = survivors[j]
                if a["photo_index"] != b["photo_index"]:
                    continue
                if not boxes_adjacent(a["box"], b["box"]):
                    continue
                frag = is_fragment(a["reading"]) or is_fragment(b["reading"])
                echo = bool(shared_rare_token(a["reading"].get("title"), b["reading"].get("title")))
                if frag or echo:
                    if echo and not frag:
                        # same spine read twice: drop the less complete reading
                        loser = i if score_reading(a["reading"]) < score_reading(b["reading"]) else j
                    else:
                        loser = i if (is_fragment(a["reading"]) and not is_fragment(b["reading"])) else j
                    removed.add(loser)
                    dropped += 1
        survivors = [s for k, s in enumerate(survivors) if k not in removed]

        # 4b. cross-photo: same normalized title+author -> keep the more complete reading
        def score(c):
            return sum(1 for f in ("title", "author", "publisher") if c["reading"].get(f))

        by_text = {}
        final = []
        for cand in survivors:
            key = text_key(cand["reading"]) if not is_fragment(cand["reading"]) else None
            if key and key in by_text:
                other = by_text[key]
                if score(cand) > score(other):
                    final[final.index(other)] = cand
                    by_text[key] = cand
                dropped += 1
                continue
            if key:
                by_text[key] = cand
            final.append(cand)

        # Phase 5: lookup for non-fragmentary readings
        def do_lookup(c):
            reading = c["reading"]
            if is_fragment(reading):
                return None
            result = lookup_isbn("", title=reading.get("title"), author=reading.get("author"))
            if not result.get("found") and reading.get("author"):
                # a mangled author poisons the query: retry title-only
                result = lookup_isbn("", title=reading.get("title"), author=None)
            if not result.get("found"):
                return None
            cands = result.get("candidates") or []
            if not cands:
                return None
            # accept the first candidate only if it actually resembles the reading;
            # a hallucinated reading that matches a random real book is worse than no match
            best = None
            for cand in cands[:3]:
                if title_similarity(reading.get("title"), cand.get("title")) >= 0.5:
                    best = cand
                    break
            if best is None:
                return None
            source = (result.get("sources") or [result.get("source")])[0]
            return {"source": source, "candidate": best, "alternatives": len(cands) - 1}

        with ThreadPoolExecutor(max_workers=4) as pool:
            matches = list(pool.map(do_lookup, final))
        for cand, match in zip(final, matches):
            cand["match"] = match

        # Phase 6: write final items ordered by photo/position
        final.sort(key=lambda c: (c["photo_index"], c["box"]["x"]))
        identified = 0
        unidentified = 0
        for pos, cand in enumerate(final):
            crop_name = f"spine_{pos:03d}.jpg"
            crop_path = crops_dir / crop_name
            cand["crop"].convert("RGB").save(crop_path, "JPEG", quality=90)
            if "tmp" in cand and Path(cand["tmp"]).exists():
                Path(cand["tmp"]).unlink(missing_ok=True)
            status = "identified" if cand["match"] else "unidentified"
            if cand["match"]:
                identified += 1
            else:
                unidentified += 1
            db.add(ShelfScanItem(
                job_id=job.id,
                position=pos,
                crop_path=f"/uploads/shelfscan/{job.id}/crops/{crop_name}",
                photo_index=cand["photo_index"],
                box=cand["box"],
                reading=cand["reading"],
                match=cand["match"],
                status=status,
                dedupe_key=text_key(cand["reading"]) or None,
            ))
        for tmp in crops_dir.glob("tmp_*.jpg"):
            tmp.unlink(missing_ok=True)

        # GDPR minimization: delete original photos once crops exist
        for photo in photo_files:
            photo.unlink(missing_ok=True)
        try:
            photos_dir.rmdir()
        except OSError:
            pass

        job.photo_count = len(photo_files)
        job.status = "done"
        job.completed_at = datetime.now(timezone.utc)
        job.result_summary = {
            "detected": len(candidates),
            "unique": len(final),
            "duplicates_dropped": dropped,
            "identified": identified,
            "unidentified": unidentified,
            "personal_items_notes": personal_notes,
        }
        db.commit()
    except Exception as exc:
        logger.exception("SHELFSCAN job failed")
        try:
            job = db.query(ShelfScanJob).filter_by(id=job_id).first()
            if job:
                job.status = "failed"
                job.error = str(exc)
                job.completed_at = datetime.now(timezone.utc)
                db.commit()
        except Exception:
            pass
    finally:
        db.close()
