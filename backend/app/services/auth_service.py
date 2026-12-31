"""App metadata, settings persistence, JWT secret management, and member code generation."""

from __future__ import annotations

import secrets
from pymongo.database import Database

from app.models.schemas import default_settings
from app.utils.auth_utils import get_runtime_jwt_secret, set_runtime_jwt_secret
from config import Config

META_DOC_ID = "gymguard_meta"


def get_meta_doc(db: Database) -> dict:
    doc = db.app_state.find_one({"_id": META_DOC_ID})
    if not doc:
        secret = Config.JWT_SECRET or secrets.token_hex(32)
        doc = {
            "_id": META_DOC_ID,
            "settings": default_settings(),
            "evaluation": None,
            "adminPasscodeClaimed": False,
            "jwtSecret": secret,
        }
        db.app_state.insert_one(doc)
    # Use env JWT_SECRET if explicitly set, otherwise reuse the persisted DB secret
    if Config.JWT_SECRET:
        set_runtime_jwt_secret(Config.JWT_SECRET)
    elif doc.get("jwtSecret"):
        set_runtime_jwt_secret(doc["jwtSecret"])
    else:
        persisted = get_runtime_jwt_secret()
        db.app_state.update_one({"_id": META_DOC_ID}, {"$set": {"jwtSecret": persisted}})
    return doc


def get_settings(db: Database) -> dict:
    meta = get_meta_doc(db)
    base = default_settings()
    saved = meta.get("settings") or {}
    merged = {**base, **saved}
    if "planPrices" in saved and isinstance(saved["planPrices"], dict):
        merged["planPrices"] = {**base["planPrices"], **saved["planPrices"]}
    return merged


def save_settings(db: Database, settings: dict) -> None:
    get_meta_doc(db)
    db.app_state.update_one(
        {"_id": META_DOC_ID},
        {"$set": {"settings": settings}},
        upsert=True,
    )


def save_evaluation(db: Database, evaluation: dict) -> None:
    get_meta_doc(db)
    db.app_state.update_one(
        {"_id": META_DOC_ID},
        {"$set": {"evaluation": evaluation}},
        upsert=True,
    )


def get_evaluation(db: Database) -> dict | None:
    return get_meta_doc(db).get("evaluation")


def is_admin_setup_claimed(db: Database) -> bool:
    return bool(get_meta_doc(db).get("adminPasscodeClaimed", False))


def mark_admin_setup_claimed(db: Database) -> None:
    get_meta_doc(db)
    db.app_state.update_one(
        {"_id": META_DOC_ID},
        {"$set": {"adminPasscodeClaimed": True}},
        upsert=True,
    )


def next_member_code(db: Database) -> str:
    """Generate unique sequential code like GG-1001, GG-1002, ..."""
    max_num = 1000
    for doc in db.members.find({}, {"memberCode": 1, "_id": 0}):
        code = str(doc.get("memberCode", ""))
        if code.startswith("GG-"):
            try:
                max_num = max(max_num, int(code[3:]))
            except ValueError:
                pass
    return f"GG-{max_num + 1}"
