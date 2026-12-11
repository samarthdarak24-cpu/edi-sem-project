"""Optional MongoDB storage for consented chat logs.

All operations degrade gracefully: a missing driver or unreachable server is
reported to callers instead of breaking the request.
"""
import logging

from ..config import settings

logger = logging.getLogger("kisannexus.mongo")

_client = None


def get_collection():
    """Return the chat_logs collection, or None when MongoDB is unavailable."""
    global _client
    try:
        import pymongo
    except ImportError:
        logger.warning("pymongo is not installed; chat log storage disabled")
        return None
    try:
        if _client is None:
            _client = pymongo.MongoClient(settings.mongo_url, serverSelectionTimeoutMS=1000)
        return _client[settings.mongo_db]["chat_logs"]
    except Exception as exc:
        logger.warning("MongoDB unavailable: %s", exc)
        return None


def insert_chat_log(document: dict) -> bool:
    collection = get_collection()
    if collection is None:
        return False
    try:
        collection.insert_one(document)
        return True
    except Exception as exc:
        logger.warning("could not store chat log: %s", exc)
        return False


def delete_chat_logs(user_id: str) -> int:
    collection = get_collection()
    if collection is None:
        return 0
    try:
        return int(collection.delete_many({"user_id": user_id}).deleted_count)
    except Exception as exc:
        logger.warning("could not erase chat logs: %s", exc)
        return 0
