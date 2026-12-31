"""Password hashing (salted scrypt), HMAC-SHA256 JWT tokens, and RBAC decorators."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time
from functools import wraps
from typing import Callable, Optional

# Runtime JWT signing secret (loaded from env, persisted in MongoDB app_state, or generated in memory)
_runtime_jwt_secret: str = os.getenv("JWT_SECRET", "").strip() or secrets.token_hex(32)
_jwt_ttl_seconds: int = int(os.getenv("JWT_TTL_SECONDS", str(60 * 60 * 12)))
# In-memory revoked token set for logout support
_revoked_tokens: set[str] = set()


def set_runtime_jwt_secret(secret: str) -> None:
    global _runtime_jwt_secret
    if secret and len(secret) >= 16:
        _runtime_jwt_secret = secret


def get_runtime_jwt_secret() -> str:
    return _runtime_jwt_secret


def hash_password(password: str) -> str:
    """Hash password with per-user random salt using scrypt."""
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(
        password.encode("utf-8"),
        salt=salt.encode("utf-8"),
        n=16384,
        r=8,
        p=1,
        dklen=64,
    )
    return f"scrypt${salt}${derived.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify password against stored salted scrypt hash in constant time."""
    if not isinstance(stored_hash, str) or not stored_hash.startswith("scrypt$"):
        return False
    parts = stored_hash.split("$")
    if len(parts) != 3:
        return False
    _, salt, expected_hex = parts
    try:
        derived = hashlib.scrypt(
            password.encode("utf-8"),
            salt=salt.encode("utf-8"),
            n=16384,
            r=8,
            p=1,
            dklen=64,
        )
        return hmac.compare_digest(derived.hex(), expected_hex)
    except Exception:
        return False


def timing_safe_match(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))


def _b64url_encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _b64url_decode(data: str) -> bytes:
    padding = "=" * (-len(data) % 4)
    return base64.urlsafe_b64decode(data + padding)


def sign_jwt(user: dict) -> str:
    """Create a signed HS256 JWT containing user identity and role."""
    now = int(time.time())
    header = {"alg": "HS256", "typ": "JWT"}
    payload = {
        "sub": user["id"],
        "email": user["email"],
        "name": user["name"],
        "role": user["role"],
        "iat": now,
        "exp": now + _jwt_ttl_seconds,
    }
    encoded_header = _b64url_encode(json.dumps(header, separators=(",", ":")).encode("utf-8"))
    encoded_payload = _b64url_encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    sig = hmac.new(_runtime_jwt_secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{encoded_header}.{encoded_payload}.{_b64url_encode(sig)}"


def verify_jwt(token: str) -> Optional[dict]:
    """Verify signature, expiration, and revocation status of a JWT."""
    if not token or token in _revoked_tokens:
        return None
    parts = token.split(".")
    if len(parts) != 3:
        return None
    encoded_header, encoded_payload, encoded_sig = parts
    signing_input = f"{encoded_header}.{encoded_payload}".encode("ascii")
    expected_sig = _b64url_encode(
        hmac.new(_runtime_jwt_secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    )
    if not hmac.compare_digest(encoded_sig, expected_sig):
        return None
    try:
        payload = json.loads(_b64url_decode(encoded_payload).decode("utf-8"))
    except Exception:
        return None
    if not isinstance(payload, dict) or payload.get("exp", 0) < int(time.time()):
        return None
    return payload


def revoke_token(token: str) -> None:
    if token:
        _revoked_tokens.add(token)


def extract_bearer_token() -> Optional[str]:
    from flask import request

    header = request.headers.get("Authorization", "")
    if header.startswith("Bearer "):
        token = header[7:].strip()
        return token or None
    return None


def to_safe_user(user: dict) -> dict:
    """Never expose password hashes or internal MongoDB fields to clients."""
    return {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "role": user["role"],
        "authProvider": "local",
        "createdAt": user.get("createdAt", ""),
        "lastLoginAt": user.get("lastLoginAt"),
        "notificationPrefs": user.get(
            "notificationPrefs",
            {"highRiskAlerts": True, "expiryAlerts": True, "dailySummary": False},
        ),
    }


def require_auth(fn: Callable):
    """Flask decorator enforcing a valid Bearer JWT on protected routes."""
    @wraps(fn)
    def wrapper(*args, **kwargs):
        from flask import g, jsonify

        token = extract_bearer_token()
        payload = verify_jwt(token) if token else None
        if not payload:
            return jsonify({"error": "Authentication required. Please sign in."}), 401
        g.current_user = payload
        return fn(*args, **kwargs)
    return wrapper


def require_role(*allowed_roles: str):
    """Flask decorator enforcing role-based access control."""
    def decorator(fn: Callable):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            from flask import g, jsonify

            user = getattr(g, "current_user", None)
            if not user:
                return jsonify({"error": "Authentication required."}), 401
            if user.get("role") not in allowed_roles:
                return jsonify({"error": "You do not have permission to perform this action."}), 403
            return fn(*args, **kwargs)
        return wrapper
    return decorator
