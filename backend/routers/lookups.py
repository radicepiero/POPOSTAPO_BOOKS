from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..auth import get_current_user_uuid
from ..database import get_db
from ..models import Binding, Color, Language, Publisher, Series


router = APIRouter(prefix="/lookups", tags=["lookups"])


@router.get("/publishers")
def lookup_publishers(
    q: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    owner_uuid: str = Depends(get_current_user_uuid),
):
    query = db.query(Publisher)
    if q and q.strip():
        query = query.filter(Publisher.name.ilike(f"%{q.strip()}%"))
    items = query.order_by(Publisher.name).limit(20).all()
    return {"items": [{"id": item.id, "name": item.name} for item in items]}


@router.get("/series")
def lookup_series(
    q: Optional[str] = Query(None),
    publisher_id: Optional[int] = Query(None),
    db: Session = Depends(get_db),
    owner_uuid: str = Depends(get_current_user_uuid),
):
    query = db.query(Series)
    if q and q.strip():
        query = query.filter(Series.name.ilike(f"%{q.strip()}%"))
    if publisher_id:
        query = query.filter((Series.publisher_id == publisher_id) | (Series.publisher_id.is_(None)))
    items = query.order_by(Series.name).limit(20).all()
    return {"items": [{"id": item.id, "name": item.name, "publisher_id": item.publisher_id} for item in items]}


@router.get("/bindings")
def lookup_bindings(
    q: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    owner_uuid: str = Depends(get_current_user_uuid),
):
    query = db.query(Binding)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(Binding.name.ilike(like) | Binding.name_ita.ilike(like))
    items = query.order_by(func.coalesce(Binding.name_ita, Binding.name)).limit(20).all()
    return {"items": [{"id": item.id, "name": item.name, "name_ita": item.name_ita} for item in items]}


@router.get("/colors")
def lookup_colors(
    q: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    owner_uuid: str = Depends(get_current_user_uuid),
):
    query = db.query(Color)
    if q and q.strip():
        query = query.filter(Color.name.ilike(f"%{q.strip()}%"))
    items = query.order_by(Color.name).limit(20).all()
    return {"items": [{"id": item.id, "name": item.name} for item in items]}


@router.get("/languages")
def lookup_languages(
    q: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    owner_uuid: str = Depends(get_current_user_uuid),
):
    query = db.query(Language)
    if q and q.strip():
        like = f"%{q.strip()}%"
        query = query.filter(Language.name.ilike(like) | Language.code.ilike(like))
    items = query.order_by(Language.name).limit(20).all()
    return {"items": [{"id": item.id, "code": item.code, "name": item.name} for item in items]}
