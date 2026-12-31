"""MongoDB Atlas connection helper using PyMongo."""

from __future__ import annotations

from typing import Optional
from pymongo import MongoClient, ASCENDING
from pymongo.database import Database
from pymongo.errors import PyMongoError

from config import Config

_client: Optional[MongoClient] = None
_db: Optional[Database] = None


def init_db() -> Optional[Database]:
    """Connect to MongoDB Atlas using MONGO_URI and ensure basic indexes."""
    global _client, _db

    if not Config.MONGO_URI:
        print("Warning: MONGO_URI is not set. Set it in backend/.env to connect MongoDB Atlas.")
        return None

    try:
        _client = MongoClient(Config.MONGO_URI, serverSelectionTimeoutMS=8000)
        _client.admin.command("ping")
        _db = _client[Config.MONGO_DB_NAME]

        # Helpful unique/lookup indexes
        _db.users.create_index([("email", ASCENDING)], unique=True)
        _db.members.create_index([("email", ASCENDING)], unique=True)
        _db.members.create_index([("memberCode", ASCENDING)], unique=True)
        _db.attendance.create_index([("memberId", ASCENDING), ("date", ASCENDING)])
        _db.memberships.create_index([("memberId", ASCENDING)])
        _db.predictions.create_index([("memberId", ASCENDING)], unique=True)
        _db.alerts.create_index([("eventKey", ASCENDING)], unique=True)
        _db.reminders.create_index([("eventKey", ASCENDING)], unique=True)

        print(f"Connected to MongoDB Atlas (database: {Config.MONGO_DB_NAME})")
        return _db
    except PyMongoError as exc:
        print(f"MongoDB connection failed: {exc}")
        _client = None
        _db = None
        return None


def get_db() -> Database:
    """Return the active MongoDB database instance, raising clearly if unconfigured."""
    global _db
    if _db is None:
        _db = init_db()
    if _db is None:
        raise RuntimeError(
            "MongoDB is not connected. Add a valid MONGO_URI in backend/.env and restart Flask."
        )
    return _db


def get_storage_status() -> dict:
    """Return non-sensitive connection status for /api/health and /api/settings."""
    return {
        "storage": "mongodb_atlas" if _db is not None else "disconnected",
        "mongoConfigured": bool(Config.MONGO_URI),
    }


def strip_mongo_id(doc: Optional[dict]) -> Optional[dict]:
    """Remove internal MongoDB _id field before returning JSON to React."""
    if doc is None:
        return None
    cleaned = dict(doc)
    cleaned.pop("_id", None)
    return cleaned


def strip_mongo_ids(docs: list[dict]) -> list[dict]:
    return [strip_mongo_id(d) for d in docs if d is not None]
