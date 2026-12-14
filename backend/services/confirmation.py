import re
from typing import Optional
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from sqlalchemy.orm import Session
from ..models import Author, AuthorRole, Binding, Color, Language, Publisher, Series, Work, Edition, EditionVariant, EditionVariantImage, Copy, CopyEnrichmentJob, WorksAuthor, EditionsAuthor, EditionsWork


# ---------------------------------------------------------------------------
# ISBN-10 / ISBN-13 conversion
# ---------------------------------------------------------------------------

def isbn13_to_isbn10(isbn13: str) -> Optional[str]:
    """Convert a 978-prefixed ISBN-13 to ISBN-10. Returns None for 979 prefix."""
    clean = isbn13.replace("-", "")
    if len(clean) != 13 or not clean.startswith("978"):
        return None
    body = clean[3:12]  # 9 digits without check
    total = sum(int(d) * (i + 1) for i, d in enumerate(body))
    remainder = total % 11
    check = "X" if remainder == 10 else str(remainder)
    return body + check


def isbn10_to_isbn13(isbn10: str) -> Optional[str]:
    """Convert an ISBN-10 to ISBN-13 (978 prefix)."""
    clean = isbn10.replace("-", "")
    if len(clean) != 10:
        return None
    body = "978" + clean[:9]
    total = sum(int(d) * (1 if i % 2 == 0 else 3) for i, d in enumerate(body))
    check = (10 - (total % 10)) % 10
    return body + str(check)


def normalize_isbn_pair(isbn: Optional[str] = None,
                        isbn10: Optional[str] = None,
                        isbn13: Optional[str] = None) -> tuple[Optional[str], Optional[str]]:
    """Return (isbn13, isbn10) computing the missing one when possible."""
    # Resolve from generic isbn if specific ones are missing
    if isbn:
        clean = isbn.replace("-", "")
        if len(clean) == 13 and not isbn13:
            isbn13 = clean
        elif len(clean) == 10 and not isbn10:
            isbn10 = clean

    # Compute missing counterpart
    if isbn13 and not isbn10:
        isbn10 = isbn13_to_isbn10(isbn13)
    elif isbn10 and not isbn13:
        isbn13 = isbn10_to_isbn13(isbn10)

    return isbn13, isbn10


def split_roles(role: str) -> list[str]:
    """External sources may merge roles ("graphic design and cover design") — split them."""
    parts = [part.strip() for part in re.split(r"\s+and\s+|,", role.lower()) if part.strip()]
    return [part[:50] for part in parts] or ["author"]


def ensure_author_role(role: str, name_ita: str, db: Session) -> None:
    existing = db.query(AuthorRole).filter_by(role=role).first()
    if not existing:
        db.add(AuthorRole(role=role[:50], name_ita=name_ita[:50]))
        db.flush()


def split_name(full_name: str):
    parts = full_name.strip().split()
    if len(parts) == 1:
        return "", parts[0]
    return " ".join(parts[:-1]), parts[-1]


def normalize_source(source: str) -> str:
    return {"openai_vision": "openai"}.get(source, source)


def find_or_create_author(full_name: str, source: str, db: Session) -> Author:
    given, family = split_name(full_name)
    author = db.query(Author).filter(
        Author.given_name == given,
        Author.family_name == family,
    ).first()
    if author:
        return author
    author = Author(
        given_name=given,
        family_name=family,
        status="proposed",
        source=source,
    )
    db.add(author)
    db.flush()
    return author


def find_or_create_publisher(name: Optional[str], source: str, db: Session) -> Optional[Publisher]:
    if not name:
        return None
    publisher = db.query(Publisher).filter(Publisher.name == name).first()
    if publisher:
        return publisher
    publisher = Publisher(name=name, status="proposed", source=source)
    db.add(publisher)
    db.flush()
    return publisher


def find_or_create_series(name: Optional[str], publisher_id: Optional[int], source: str, db: Session) -> Optional[Series]:
    if not name or not name.strip():
        return None
    clean = name.strip()
    query = db.query(Series).filter(Series.name.ilike(clean))
    if publisher_id:
        match = query.filter(Series.publisher_id == publisher_id).first()
        if match:
            return match
    series = query.first()
    if series:
        if publisher_id and not series.publisher_id:
            series.publisher_id = publisher_id
        return series
    series = Series(name=clean, publisher_id=publisher_id)
    db.add(series)
    db.flush()
    return series


def find_or_create_binding(name: Optional[str], db: Session) -> Optional[Binding]:
    if not name or not name.strip():
        return None
    clean = name.strip()
    binding = db.query(Binding).filter(
        (Binding.name.ilike(clean)) | (Binding.name_ita.ilike(clean))
    ).first()
    if binding:
        return binding
    binding = Binding(name=clean, name_ita=clean)
    db.add(binding)
    db.flush()
    return binding


def find_or_create_color(name: Optional[str], db: Session) -> Optional[Color]:
    if not name or not name.strip():
        return None
    clean = name.strip()
    color = db.query(Color).filter(Color.name.ilike(clean)).first()
    if color:
        return color
    color = Color(name=clean)
    db.add(color)
    db.flush()
    return color


def find_or_create_language(value: Optional[str], db: Session) -> Optional[Language]:
    """Match a language by code or name; create it if unknown."""
    if not value or not value.strip():
        return None
    clean = value.strip()
    language = db.query(Language).filter(
        (Language.code.ilike(clean)) | (Language.name.ilike(clean))
    ).first()
    if language:
        return language
    language = Language(code=clean.lower()[:10], name=clean)
    db.add(language)
    db.flush()
    return language


def find_or_create_work(
    original_title: Optional[str],
    year: Optional[int],
    authors: list[str],
    source: str,
    db: Session,
    subtitle: Optional[str] = None,
    era: Optional[int] = None,
    language: Optional[str] = None,
) -> Work:
    title = (original_title or "Titolo sconosciuto").strip()
    candidates = db.query(Work).filter(Work.original_title.ilike(title)).all()
    work = None
    if candidates and authors:
        author_names = {name.strip().lower() for name in authors if name.strip()}
        for candidate in candidates:
            rows = (
                db.query(Author)
                .join(WorksAuthor, WorksAuthor.author_id == Author.id)
                .filter(WorksAuthor.work_id == candidate.id)
                .all()
            )
            names = {f"{a.given_name} {a.family_name}".strip().lower() for a in rows}
            if names & author_names:
                work = candidate
                break
    if not work and candidates:
        work = candidates[0]
    if not work:
        work = Work(
            original_title=title,
            publishing_era=era or 1,
            status="proposed",
            source=source,
        )
        db.add(work)
        db.flush()
    if subtitle and not work.original_subtitle:
        work.original_subtitle = subtitle
    if year and not work.publishing_year:
        work.publishing_year = year
    # Era is only ever "upgraded" to BCE; a default CE never overwrites it.
    if era == -1 and work.publishing_era != -1:
        work.publishing_era = -1
    if language and not work.original_language_id:
        lang = find_or_create_language(language, db)
        if lang:
            work.original_language_id = lang.id
    for author_name in authors:
        author = find_or_create_author(author_name, source, db)
        existing = db.query(WorksAuthor).filter_by(
            work_id=work.id, author_id=author.id, role="author",
        ).first()
        if not existing:
            db.add(WorksAuthor(work_id=work.id, author_id=author.id, role="author"))
    return work


def _resolve_work_language(work_data: dict, edition: Edition, db: Session) -> Optional[str]:
    """Deduce the work's original language: an explicit value wins; when the
    original title equals the edition title the work is in the same language."""
    language = work_data.get("original_language")
    if language:
        return language
    original_title = (work_data.get("original_title") or "").strip()
    if original_title and original_title.casefold() == (edition.title or "").strip().casefold() and edition.language_id:
        lang = db.query(Language).filter(Language.id == edition.language_id).first()
        return lang.name if lang else None
    return None


def link_work_from_data(edition: Edition, work_data: dict, authors: list[str], source: str, db: Session) -> Optional[Work]:
    """Find-or-create the work described by work_data and link the edition to it."""
    original_title = (work_data.get("original_title") or "").strip()
    if not original_title:
        return None
    work = find_or_create_work(
        original_title,
        work_data.get("publication_year"),
        [name for name in authors if name and name.strip()],
        source,
        db,
        subtitle=work_data.get("original_subtitle"),
        era=work_data.get("publishing_era"),
        language=_resolve_work_language({**work_data, "original_title": original_title}, edition, db),
    )
    link_edition_to_work(edition.id, work.id, db)
    return work


def _fill_missing(edition: Edition, **kwargs) -> bool:
    """Set attributes on edition only where the current value is None/empty.
    Returns True if anything was changed."""
    changed = False
    for attr, new_value in kwargs.items():
        if new_value is None:
            continue
        current = getattr(edition, attr, None)
        if current is None or (isinstance(current, list) and len(current) == 0):
            setattr(edition, attr, new_value)
            changed = True
    if changed and edition.source_data and kwargs.get("source_data"):
        merged = {**edition.source_data, **kwargs["source_data"]}
        edition.source_data = merged
    return changed


def _image_identity(url: str) -> str:
    parts = urlsplit(url)
    query = urlencode([(key, value) for key, value in parse_qsl(parts.query) if key != "zoom"])
    return urlunsplit((parts.scheme, parts.netloc, parts.path, query, parts.fragment))


def _ensure_default_variant(edition: Edition, db: Session, covers: Optional[list[str]] = None, source_data: Optional[dict] = None, source: str = "manual") -> EditionVariant:
    variant = db.query(EditionVariant).filter_by(edition_id=edition.id, is_default=True).first()
    if not variant:
        variant = EditionVariant(
            edition_id=edition.id,
            label="Variante principale",
            pages=edition.pages,
            status=edition.status,
            source=source,
            is_default=True,
        )
        db.add(variant)
        db.flush()

    # Merge candidate images without duplicating kinds already present.
    existing_images = db.query(EditionVariantImage).filter_by(edition_variant_id=variant.id).all()
    image_identities = {_image_identity(image.url) for image in existing_images if image.url}
    existing_kinds = {image.kind for image in existing_images}
    position_by_kind: dict[str, int] = {}
    for image in existing_images:
        position_by_kind[image.kind] = max(position_by_kind.get(image.kind, 0), (image.position or 0) + 1)

    def add_image(kind: str, url: str, is_primary: bool = False) -> None:
        if not url or _image_identity(url) in image_identities:
            return
        if kind in {"front", "back", "spine"} and kind in existing_kinds:
            return
        image_identities.add(_image_identity(url))
        existing_kinds.add(kind)
        pos = position_by_kind.get(kind, 0)
        position_by_kind[kind] = pos + 1
        db.add(EditionVariantImage(
            edition_variant_id=variant.id,
            kind=kind,
            url=url,
            position=pos,
            is_primary=is_primary,
            source=source,
        ))

    merged_source_data = {**(edition.source_data or {}), **(source_data or {})}
    images = merged_source_data.get("images") or {}
    if isinstance(images, dict):
        for key, url in images.items():
            normalized = str(key).lower()
            kind = (
                "front" if normalized == "front cover"
                else "back" if normalized == "back cover"
                else "spine" if normalized == "spine"
                else "copyright" if normalized.startswith("copyright")
                else "other"
            )
            add_image(kind, str(url), is_primary=kind == "front" and "front" not in existing_kinds)

    for position, url in enumerate(covers or edition.covers or []):
        kind = "front" if position == 0 and "front" not in existing_kinds else "other"
        add_image(kind, url, is_primary=kind == "front")
    db.flush()
    return variant


def _editions_match(edition: Edition, title: str, subtitle: Optional[str],
                     year: Optional[int], pages: Optional[int],
                     publisher_id: Optional[int]) -> bool:
    """Check whether an existing edition without ISBN has no conflicting data
    with the incoming candidate. Fields that are None on either side are
    considered non-conflicting (they can be filled in)."""
    checks = [
        (edition.title, title),
        (edition.subtitle, subtitle),
        (edition.publishing_year, year),
        (edition.pages, pages),
        (edition.publisher_id, publisher_id),
    ]
    for existing_val, new_val in checks:
        if existing_val is not None and new_val is not None:
            if isinstance(existing_val, str) and isinstance(new_val, str):
                if existing_val.strip().lower() != new_val.strip().lower():
                    return False
            elif existing_val != new_val:
                return False
    return True


def link_edition_to_work(edition_id: int, work_id: int, db: Session, position: int = 0) -> None:
    """Create an editions_works link if it does not already exist."""
    existing = db.query(EditionsWork).filter_by(edition_id=edition_id, work_id=work_id).first()
    if not existing:
        db.add(EditionsWork(edition_id=edition_id, work_id=work_id, position=position))
        db.flush()


def find_or_create_edition(
    title: str,
    subtitle: Optional[str],
    isbn: Optional[str],
    year: Optional[int],
    publisher_id: Optional[int],
    pages: Optional[int],
    source: str,
    db: Session,
    authors: Optional[list[str]] = None,
    covers: Optional[list[str]] = None,
    source_data: Optional[dict] = None,
    isbn10: Optional[str] = None,
    isbn13: Optional[str] = None,
    force_new: bool = False,
) -> Edition:
    resolved_isbn13, resolved_isbn10 = normalize_isbn_pair(isbn, isbn10, isbn13)

    # --- 1. Search by ISBN (both representations) ---
    edition = None
    if resolved_isbn13 and not force_new:
        edition = db.query(Edition).filter(Edition.isbn13 == resolved_isbn13).first()
    if not edition and resolved_isbn10 and not force_new:
        edition = db.query(Edition).filter(Edition.isbn10 == resolved_isbn10).first()

    if edition:
        _fill_missing(
            edition,
            subtitle=subtitle,
            publishing_year=year,
            publisher_id=publisher_id,
            pages=pages,
            authors=authors,
            covers=covers,
            source_data=source_data,
            isbn13=resolved_isbn13,
            isbn10=resolved_isbn10,
        )
        _ensure_default_variant(edition, db, covers=covers, source_data=source_data, source=source)
        db.flush()
        return edition

    # --- 2. No ISBN: look for matching edition by title ---
    if not resolved_isbn13 and not resolved_isbn10 and not force_new:
        candidates = db.query(Edition).filter(
            Edition.isbn13.is_(None),
            Edition.isbn10.is_(None),
            Edition.title.ilike(title.strip()),
        ).all()
        for candidate in candidates:
            if _editions_match(candidate, title, subtitle, year, pages, publisher_id):
                _fill_missing(
                    candidate,
                    subtitle=subtitle,
                    publishing_year=year,
                    publisher_id=publisher_id,
                    pages=pages,
                    authors=authors,
                    covers=covers,
                    source_data=source_data,
                )
                _ensure_default_variant(candidate, db, covers=covers, source_data=source_data, source=source)
                db.flush()
                return candidate

    # --- 3. No match found: create new ---
    edition = Edition(
        title=title,
        subtitle=subtitle,
        isbn13=resolved_isbn13,
        isbn10=resolved_isbn10,
        publishing_year=year,
        publisher_id=publisher_id,
        pages=pages,
        authors=authors,
        covers=covers,
        source_data=source_data,
        status="proposed",
        source=source,
    )
    db.add(edition)
    db.flush()
    _ensure_default_variant(edition, db, covers=covers, source_data=source_data, source=source)
    return edition


def link_contributors(edition_id: int, contributors: list[dict], source: str, db: Session) -> None:
    for contributor in contributors:
        name = (contributor.get("name") or "").strip()
        if not name:
            continue
        author = find_or_create_author(name, source, db)
        for role in split_roles(contributor.get("role") or "author"):
            ensure_author_role(role, role, db)
            existing = (
                db.query(EditionsAuthor)
                .filter_by(edition_id=edition_id, author_id=author.id, role=role)
                .first()
            )
            if not existing:
                db.add(EditionsAuthor(edition_id=edition_id, author_id=author.id, role=role))


def unlink_contributor(edition_id: int, name: str, role: Optional[str], db: Session) -> None:
    """Remove a contributor link. With a role, deletes only that role row;
    without one, deletes all non-author rows for that person on the edition."""
    given, family = split_name((name or "").strip())
    if not given and not family:
        return
    author = db.query(Author).filter(
        Author.given_name == given,
        Author.family_name == family,
    ).first()
    if not author:
        return
    query = db.query(EditionsAuthor).filter_by(edition_id=edition_id, author_id=author.id)
    if role:
        query = query.filter(EditionsAuthor.role == role)
    else:
        query = query.filter(~EditionsAuthor.role.in_(["author", "co_author"]))
    query.delete(synchronize_session=False)


def confirm_edition_from_candidate(candidate: dict, db: Session) -> Edition:
    title = candidate.get("title")
    if not title:
        raise ValueError("Edition title missing")
    source = normalize_source(candidate.get("source") or "manual")
    publisher_name = candidate.get("publisher")
    publisher = find_or_create_publisher(publisher_name, source, db)
    isbn = candidate.get("isbn")
    source_data = {k: v for k, v in candidate.items() if v is not None}
    edition = find_or_create_edition(
        title,
        candidate.get("subtitle"),
        isbn,
        candidate.get("year"),
        publisher.id if publisher else None,
        candidate.get("pages"),
        source,
        db,
        authors=candidate.get("authors"),
        covers=candidate.get("covers"),
        source_data=source_data,
        isbn10=candidate.get("isbn10"),
        isbn13=candidate.get("isbn13"),
        force_new=bool(candidate.get("force_new")),
    )
    _enrich_edition_entities(edition, candidate, publisher.id if publisher else None, source, db)
    variant_data = dict(candidate.get("variant") or {})
    # The UI exposes a single "Collana" field at edition level: mirror it on the
    # default variant so it can provide physical defaults and show in summaries.
    if not variant_data.get("series"):
        edition_series = candidate.get("series") or []
        if edition_series:
            variant_data["series"] = edition_series[0]
    if variant_data.get("series_number") is None:
        variant_data["series_number"] = candidate.get("series_number")
    _fill_default_variant(edition, variant_data, source, db)
    contributors = candidate.get("contributors") or []
    link_contributors(edition.id, contributors, source, db)
    # Link a work only when the proposal carries an explicit original title:
    # guessing it from the edition title would persist a likely-wrong work.
    link_work_from_data(edition, dict(candidate.get("work") or {}), candidate.get("authors") or [], source, db)
    db.commit()
    db.refresh(edition)
    return edition


def _fill_default_variant(edition: Edition, variant_data: dict, source: str, db: Session) -> None:
    """Fill missing attributes on the edition's default variant from the proposal."""
    if not variant_data:
        return
    variant = db.query(EditionVariant).filter_by(edition_id=edition.id, is_default=True).first()
    if not variant:
        return

    def fill(attr: str, value) -> None:
        if value is not None and getattr(variant, attr) is None:
            setattr(variant, attr, value)

    label = variant_data.get("label")
    if label and variant.label == "Variante principale":
        variant.label = label.strip()
    fill("printing_year", variant_data.get("printing_year"))
    fill("printing_number", variant_data.get("printing_number"))
    fill("pages", variant_data.get("pages"))
    fill("series_number", variant_data.get("series_number"))
    fill("height_mm", variant_data.get("height_mm"))
    fill("width_mm", variant_data.get("width_mm"))
    fill("thickness_mm", variant_data.get("thickness_mm"))
    fill("weight_g", variant_data.get("weight_g"))
    fill("format_note", variant_data.get("format_note"))
    fill("notes", variant_data.get("notes"))
    if not variant.series_id:
        series = find_or_create_series(variant_data.get("series"), edition.publisher_id, source, db)
        if series:
            variant.series_id = series.id
    if not variant.binding_id:
        binding = find_or_create_binding(variant_data.get("binding"), db)
        if binding:
            variant.binding_id = binding.id
    if not variant.color_id:
        color = find_or_create_color(variant_data.get("color"), db)
        if color:
            variant.color_id = color.id


def _enrich_edition_entities(edition: Edition, data: dict, publisher_id: Optional[int], source: str, db: Session) -> None:
    """Fill missing relational entities (language, series, era) on the edition."""
    if not edition.language_id:
        language = find_or_create_language(data.get("language"), db)
        if language:
            edition.language_id = language.id
    if not edition.series_id:
        series_names = data.get("series") or []
        # The UI exposes "Collana" on the variant (physical book): mirror it up.
        variant_series = (data.get("variant") or {}).get("series")
        if not series_names and variant_series:
            series_names = [variant_series]
        series = find_or_create_series(series_names[0] if series_names else None, publisher_id, source, db)
        if series:
            edition.series_id = series.id
    if not edition.series_number:
        edition.series_number = data.get("series_number") or (data.get("variant") or {}).get("series_number")
    if not edition.publishing_era:
        edition.publishing_era = data.get("publishing_era")


def confirm_edition_from_job(
    job_id: str,
    proposal_index: int = 0,
    manual_data: Optional[dict] = None,
    db: Session = None,
) -> Edition:
    job = db.query(CopyEnrichmentJob).filter(CopyEnrichmentJob.id == job_id).first()
    if not job or not job.result:
        raise ValueError("Job not found or incomplete")
    candidates = job.result.get("candidates", [])
    if candidates:
        if proposal_index < 0 or proposal_index >= len(candidates):
            raise ValueError("Invalid proposal index")
        edition_data = {**candidates[proposal_index]}
    else:
        edition_data = {**(job.result.get("proposed_edition") or {})}
    if manual_data:
        edition_data.update({key: value for key, value in manual_data.items() if value is not None})
    local_edition_id = edition_data.get("local_edition_id")
    if local_edition_id:
        edition = db.query(Edition).filter(Edition.id == local_edition_id).first()
        if not edition:
            raise ValueError("Local edition not found")
        return edition
    title = edition_data.get("title")
    if not title:
        raise ValueError("Edition title missing")
    source = normalize_source(edition_data.get("source") or "manual")
    publishers = edition_data.get("publishers") or []
    publisher_name = edition_data.get("publisher") or (publishers[0] if publishers else None)
    publisher = find_or_create_publisher(publisher_name, source, db)
    isbn = edition_data.get("isbn")
    source_data = {k: v for k, v in edition_data.items() if v is not None}
    edition = find_or_create_edition(
        title,
        edition_data.get("subtitle"),
        isbn,
        edition_data.get("year"),
        publisher.id if publisher else None,
        edition_data.get("pages"),
        source,
        db,
        authors=edition_data.get("authors"),
        covers=edition_data.get("covers"),
        source_data=source_data,
    )
    _enrich_edition_entities(edition, edition_data, publisher.id if publisher else None, source, db)
    contributors = edition_data.get("contributors") or []
    link_contributors(edition.id, contributors, source, db)
    db.commit()
    db.refresh(edition)
    return edition


def confirm_copy_from_job(
    copy_id: int,
    job_id: Optional[str] = None,
    proposal_index: int = 0,
    manual_data: Optional[dict] = None,
    db: Session = None,
) -> Copy:
    copy = db.query(Copy).filter(Copy.id == copy_id).first()
    if not copy:
        raise ValueError("Copy not found")

    edition_data = {}
    work_data = {}
    if job_id:
        job = db.query(CopyEnrichmentJob).filter(CopyEnrichmentJob.id == job_id).first()
        if not job or not job.result:
            raise ValueError("Job not found or incomplete")
        candidates = job.result.get("candidates", [])
        if candidates:
            if proposal_index < 0 or proposal_index >= len(candidates):
                raise ValueError("Invalid proposal index")
            edition_data = {**candidates[proposal_index]}
            work_data = {
                "original_title": edition_data.get("work_title"),
                "authors": edition_data.get("authors"),
            }
        else:
            # Backward compatibility with old single-proposal results
            edition_data = {**(job.result.get("proposed_edition") or {})}
            work_data = {**(job.result.get("proposed_work") or {})}

    source = normalize_source(edition_data.get("source") or "manual")
    if manual_data:
        edition_data.update({key: value for key, value in manual_data.items() if value is not None})
        work_data.update({
            "original_title": edition_data.get("work_title") or work_data.get("original_title"),
            "authors": edition_data.get("authors") or work_data.get("authors"),
        })
    if not edition_data:
        raise ValueError("Edition metadata missing")

    local_edition_id = edition_data.get("local_edition_id")
    if local_edition_id:
        edition = db.query(Edition).filter(Edition.id == local_edition_id).first()
        if not edition:
            raise ValueError("Local edition not found")
        copy.edition_id = edition.id
        variant = db.query(EditionVariant).filter_by(edition_id=edition.id, is_default=True).first()
        copy.edition_variant_id = variant.id if variant else None
        copy.status = "approved"
        db.commit()
        db.refresh(copy)
        return copy

    authors = edition_data.get("authors") or work_data.get("authors") or []

    ensure_author_role("author", "autore", db)

    original_title = work_data.get("original_title")
    year = edition_data.get("year")

    work = find_or_create_work(original_title, year, authors, source, db) if original_title else None
    publishers = edition_data.get("publishers") or []
    publisher_name = edition_data.get("publisher") or (publishers[0] if publishers else None)
    publisher = find_or_create_publisher(publisher_name, source, db)
    source_data = {k: v for k, v in edition_data.items() if v is not None}
    edition = find_or_create_edition(
        edition_data.get("title") or original_title or "Edizione sconosciuta",
        edition_data.get("subtitle"),
        edition_data.get("isbn"),
        year,
        publisher.id if publisher else None,
        edition_data.get("pages"),
        source,
        db,
        authors=authors,
        covers=edition_data.get("covers"),
        source_data=source_data,
    )
    # Link edition to work via many-to-many, only when we have an explicit title
    if work:
        link_edition_to_work(edition.id, work.id, db)

    for author_name in authors:
        author = find_or_create_author(author_name, source, db)
        existing = db.query(EditionsAuthor).filter_by(
            edition_id=edition.id,
            author_id=author.id,
            role="author",
        ).first()
        if not existing:
            db.add(EditionsAuthor(edition_id=edition.id, author_id=author.id, role="author"))

    contributors = edition_data.get("contributors") or []
    link_contributors(edition.id, contributors, source, db)

    copy.edition_id = edition.id
    variant = db.query(EditionVariant).filter_by(edition_id=edition.id, is_default=True).first()
    copy.edition_variant_id = variant.id if variant else None
    copy.status = "approved"
    db.commit()
    db.refresh(copy)
    return copy
