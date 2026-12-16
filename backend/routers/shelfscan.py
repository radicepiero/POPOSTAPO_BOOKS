import pathlib
import uuid as uuid_module

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from ..auth import get_current_user_uuid
from ..database import get_db
from ..models import Copy, CopyEnrichmentJob, ShelfScanItem, ShelfScanJob
from ..services.confirmation import confirm_copy_from_job
from ..services.shelfscan import process_shelf_scan_job

router = APIRouter(prefix="/shelf-scan", tags=["shelf-scan"])

UPLOAD_DIR = pathlib.Path(__file__).resolve().parent.parent / "uploads"


def _item_to_dict(item: ShelfScanItem) -> dict:
    return {
        "id": str(item.id),
        "position": item.position,
        "crop_url": item.crop_path,
        "photo_index": item.photo_index,
        "reading": item.reading,
        "match": item.match,
        "status": item.status,
    }


def _get_job(job_id: str, owner_uuid: str, db: Session) -> ShelfScanJob:
    job = db.query(ShelfScanJob).filter_by(id=job_id, owner_uuid=uuid_module.UUID(owner_uuid)).first()
    if not job:
        raise HTTPException(status_code=404, detail="Scan job not found")
    return job


@router.post("", status_code=201)
def create_scan(
    background_tasks: BackgroundTasks,
    photos: list[UploadFile] = File(...),
    shelf_id: int | None = Form(None),
    db: Session = Depends(get_db),
    owner_uuid: str = Depends(get_current_user_uuid),
):
    if not photos:
        raise HTTPException(status_code=400, detail="At least one photo required")
    if len(photos) > 10:
        raise HTTPException(status_code=400, detail="Too many photos (max 10)")

    job = ShelfScanJob(
        owner_uuid=uuid_module.UUID(owner_uuid),
        shelf_id=shelf_id,
        status="processing",
        photo_count=len(photos),
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    photos_dir = UPLOAD_DIR / "shelfscan" / str(job.id) / "photos"
    photos_dir.mkdir(parents=True, exist_ok=True)
    for index, photo in enumerate(photos):
        data = photo.file.read()
        (photos_dir / f"photo{index}.jpg").write_bytes(data)

    background_tasks.add_task(process_shelf_scan_job, job.id)
    return {"job_id": str(job.id), "status": "processing"}


@router.get("/{job_id}")
def get_scan(
    job_id: str,
    db: Session = Depends(get_db),
    owner_uuid: str = Depends(get_current_user_uuid),
):
    job = _get_job(job_id, owner_uuid, db)
    items = (
        db.query(ShelfScanItem)
        .filter_by(job_id=job.id)
        .order_by(ShelfScanItem.position)
        .all()
    )
    return {
        "job_id": str(job.id),
        "status": job.status,
        "error": job.error,
        "photo_count": job.photo_count,
        "shelf_id": job.shelf_id,
        "result_summary": job.result_summary,
        "items": [_item_to_dict(item) for item in items],
    }


@router.post("/{job_id}/items/{item_id}/status")
def set_item_status(
    job_id: str,
    item_id: str,
    status: str = Form(...),
    db: Session = Depends(get_db),
    owner_uuid: str = Depends(get_current_user_uuid),
):
    if status not in ("rejected", "identified", "unidentified"):
        raise HTTPException(status_code=400, detail="Invalid status")
    job = _get_job(job_id, owner_uuid, db)
    item = db.query(ShelfScanItem).filter_by(id=item_id, job_id=job.id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if item.status == "confirmed":
        raise HTTPException(status_code=400, detail="Item already confirmed")
    item.status = status
    db.commit()
    return {"id": item_id, "status": status}


@router.post("/{job_id}/confirm")
def confirm_scan(
    job_id: str,
    db: Session = Depends(get_db),
    owner_uuid: str = Depends(get_current_user_uuid),
):
    """Create copies for every identified, non-rejected item.

    Local-edition matches become approved copies directly; external matches
    go through the proposal flow reusing confirm_copy_from_job.
    """
    job = _get_job(job_id, owner_uuid, db)
    if job.status != "done":
        raise HTTPException(status_code=400, detail="Scan not completed")
    items = (
        db.query(ShelfScanItem)
        .filter_by(job_id=job.id, status="identified")
        .order_by(ShelfScanItem.position)
        .all()
    )
    results = []
    for item in items:
        candidate = (item.match or {}).get("candidate")
        if not candidate:
            continue
        try:
            copy = Copy(
                owner_uuid=uuid_module.UUID(owner_uuid),
                shelf_id=job.shelf_id,
                status="draft",
            )
            db.add(copy)
            db.flush()
            enrich_job = CopyEnrichmentJob(
                copy_id=copy.id,
                owner_uuid=uuid_module.UUID(owner_uuid),
                status="completed",
                result={"candidates": [candidate]},
            )
            db.add(enrich_job)
            db.flush()
            confirmed = confirm_copy_from_job(copy.id, job_id=str(enrich_job.id), proposal_index=0, db=db)
            item.status = "confirmed"
            results.append({
                "item_id": str(item.id),
                "copy_id": confirmed.id,
                "edition_id": confirmed.edition_id,
                "copy_status": confirmed.status,
            })
        except Exception as exc:
            db.rollback()
            results.append({"item_id": str(item.id), "error": str(exc)})
    db.commit()
    created = sum(1 for r in results if r.get("copy_id"))
    return {
        "confirmed": created,
        "errors": [r for r in results if r.get("error")],
        "results": results,
    }
