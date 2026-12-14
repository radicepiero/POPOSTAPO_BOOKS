"""OpenAI Vision service for book cover analysis."""

import base64
import json
import logging
from pathlib import Path

from openai import OpenAI

from ..config import settings

logger = logging.getLogger(__name__)

COVER_PROMPT = """Analyze these book images and extract only metadata clearly visible across them.
Images are provided with roles: "front cover", "back cover", one or more "copyright or title page" images, and "spine".
Images labelled "catalog cover" come from external catalogs: they show the listed edition, not necessarily the user's physical copy — use them as reference, but prefer the physical photos when they disagree.
Use all images together, but do not infer bibliographic facts that are not visible.
Return a JSON object with exactly these fields, using null for missing scalar values:
{
  "title": "book title",
  "subtitle": "subtitle if visible",
  "authors": ["author1", "author2"],
  "contributors": [{"name": "person name exactly as printed", "role": "role exactly as printed on the page (e.g. 'traduzione di', 'a cura di', 'introduzione di', 'illustrazioni di'); if no role is printed, use null"}],
  "publisher": "publisher name",
  "isbn": "ISBN if visible, normalized to 10 or 13 characters",
  "year": 2024,
  "language": "ISO 639-3 code",
  "series": "series or collection name if visible",
  "series_number": "volume number within the series if visible, else null",
  "pages": null,
  "binding": "binding type visible from the cover construction (e.g. 'paperback', 'hardcover', 'brossura', 'copertina rigida')",
  "color": "dominant color name of the front cover",
  "format_note": "physical format note if determinable (e.g. 'tascabile', 'pocket edition')",
  "printing_number": "edition/printing statement from the copyright page (e.g. 'seconda edizione', '3')",
  "printing_year": "year of this printing from the copyright page if stated, else null",
  "work": {
    "original_title": "title of the underlying work in its original language (e.g. a translation keeps the title it was first published under); same as title when not a translation",
    "original_subtitle": "original-language subtitle if determinable, else null",
    "publication_year": "year the work was first published (colophon often says 'First published', 'Originally published', 'Prima edizione'); null if unknown",
    "original_language": "language of the original work: take it from the colophon if stated, otherwise infer it from the original title text"
  },
  "personal_data_warnings": [
    {"image_role": "the role label of the image where it appears", "kind": "one of: dedication | handwritten_note | ex_libris | owner_name | ownership_stamp | other_personal", "description": "short description of what is visible, in English"}
  ]
}
List people in "authors" and "contributors" only when their names are literally printed on the images; never add people from your knowledge of the book.
Personal post-print additions — handwritten dedications or notes, names of private individuals (owners), ex-libris, ownership stamps — are NEVER bibliographic data: exclude them from every field above, but report them in "personal_data_warnings" (empty array if none). A generic greeting without any identifiable name (e.g. just 'happy birthday') is not personal data: do not report it.
Return only JSON."""


def analyze_cover(image_paths: dict[str, str]) -> dict:
    if not settings.openai_api_key:
        return {"error": "OpenAI API key not configured"}

    content = [{"type": "text", "text": COVER_PROMPT}]
    for role, image_path in image_paths.items():
        path = Path(image_path)
        if not path.is_absolute():
            path = Path(__file__).resolve().parent.parent / image_path.lstrip("/")
        if not path.exists():
            return {"error": f"Image not found: {path}"}
        mime_type = {
            ".jpg": "image/jpeg",
            ".jpeg": "image/jpeg",
            ".png": "image/png",
            ".webp": "image/webp",
        }.get(path.suffix.lower(), "image/jpeg")
        data_url = f"data:{mime_type};base64,{base64.b64encode(path.read_bytes()).decode('ascii')}"
        content.extend([
            {"type": "text", "text": f"Image role: {role}"},
            {"type": "image_url", "image_url": {"url": data_url, "detail": "high"}},
        ])

    try:
        response = OpenAI(api_key=settings.openai_api_key).chat.completions.create(
            model=settings.openai_vision_model,
            messages=[{"role": "user", "content": content}],
            response_format={"type": "json_object"},
            temperature=0,
        )
        raw_text = response.choices[0].message.content or "{}"
        metadata = json.loads(raw_text)
        if isinstance(metadata.get("authors"), str):
            metadata["authors"] = [metadata["authors"]]
        if isinstance(metadata.get("year"), str):
            try:
                metadata["year"] = int(metadata["year"])
            except ValueError:
                metadata["year"] = None
        if not isinstance(metadata.get("personal_data_warnings"), list):
            metadata["personal_data_warnings"] = []
        return {"success": True, **metadata}
    except json.JSONDecodeError as exc:
        logger.error("OpenAI returned invalid JSON: %s", raw_text[:200])
        return {"error": f"Invalid JSON from OpenAI: {exc}"}
    except Exception as exc:
        logger.error("OpenAI Vision error: %s", exc)
        return {"error": str(exc)}
