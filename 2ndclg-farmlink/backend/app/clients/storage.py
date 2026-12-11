"""Object storage for produce photos and trade documents (D-04).

The report specifies S3/MinIO for photos and documents. Uploads go to the
internal MinIO endpoint; download URLs are presigned against the public
endpoint so a browser can fetch them. Nothing is stored locally on the API
container, so the backend stays stateless.
"""
from __future__ import annotations

import threading

import boto3
from botocore.client import Config
from botocore.exceptions import BotoCoreError, ClientError

from ..config import settings

_lock = threading.Lock()
_bucket_ready = False


def _client(endpoint: str):
    return boto3.client(
        "s3",
        endpoint_url=endpoint,
        aws_access_key_id=settings.s3_access_key,
        aws_secret_access_key=settings.s3_secret_key,
        region_name=settings.s3_region,
        config=Config(signature_version="s3v4", s3={"addressing_style": "path"}),
    )


def _ensure_bucket() -> None:
    global _bucket_ready
    if _bucket_ready:
        return
    with _lock:
        if _bucket_ready:
            return
        client = _client(settings.s3_endpoint)
        try:
            client.head_bucket(Bucket=settings.s3_bucket)
        except ClientError:
            client.create_bucket(Bucket=settings.s3_bucket)
        _bucket_ready = True


def put_object(key: str, data: bytes, content_type: str) -> str:
    """Store bytes and return the object key. Raises RuntimeError when MinIO is down."""
    try:
        _ensure_bucket()
        _client(settings.s3_endpoint).put_object(
            Bucket=settings.s3_bucket,
            Key=key,
            Body=data,
            ContentType=content_type,
        )
    except (BotoCoreError, ClientError) as exc:
        raise RuntimeError(f"object storage unavailable: {exc}") from exc
    return key


def presigned_url(key: str, expires_in: int = 3600) -> str:
    """Return a browser-reachable, time-limited URL for an uploaded object."""
    client = _client(settings.s3_public_endpoint)
    return client.generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.s3_bucket, "Key": key},
        ExpiresIn=expires_in,
    )
