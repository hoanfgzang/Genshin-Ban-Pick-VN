from __future__ import annotations

import base64
import binascii
import hashlib
import re

from ..core.errors import bad_request
from ..data_loader import get_characters

MAX_DATA_URL_LENGTH = 120_000
MAX_DECODED_BYTES = 95_000
DATA_URL_RE = re.compile(r"^data:(image/(?:webp|jpeg|png));base64,([A-Za-z0-9+/=\s]+)$")


def _detect_image_mime(data: bytes) -> str | None:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def validate_and_normalize_avatar(raw: str | None) -> str | None:
    if raw is None:
        return None
    cleaned = raw.strip()
    if not cleaned:
        return None

    if cleaned.startswith("char:"):
        slug = cleaned[5:].strip()
        known_slugs = {c["slug"] for c in get_characters()}
        if not slug or slug not in known_slugs:
            raise bad_request(
                "INVALID_AVATAR_CHARACTER",
                "Nhân vật ảnh đại diện không tồn tại.",
                error_key="error.profile.invalidAvatarCharacter",
            )
        return f"char:{slug}"

    if cleaned.startswith("data:"):
        if len(cleaned) > MAX_DATA_URL_LENGTH:
            raise bad_request(
                "AVATAR_TOO_LARGE",
                "Ảnh đại diện quá lớn (vui lòng dùng ảnh đã cắt gọn dưới 90 KB).",
                error_key="error.profile.avatarTooLarge",
            )
        match = DATA_URL_RE.match(cleaned)
        if not match:
            raise bad_request(
                "INVALID_AVATAR_IMAGE",
                "Định dạng ảnh đại diện không hợp lệ (chỉ hỗ trợ PNG, JPEG, WebP).",
                error_key="error.profile.invalidAvatarImage",
            )
        b64_compact = re.sub(r"\s+", "", match.group(2))
        try:
            raw_bytes = base64.b64decode(b64_compact, validate=True)
        except (binascii.Error, ValueError) as exc:
            raise bad_request(
                "INVALID_AVATAR_IMAGE",
                "Dữ liệu ảnh đại diện không hợp lệ.",
                error_key="error.profile.invalidAvatarImage",
            ) from exc

        if len(raw_bytes) < 16 or len(raw_bytes) > MAX_DECODED_BYTES:
            raise bad_request(
                "AVATAR_TOO_LARGE",
                "Kích thước ảnh đại diện không hợp lệ.",
                error_key="error.profile.avatarTooLarge",
            )

        detected_mime = _detect_image_mime(raw_bytes)
        if detected_mime is None:
            raise bad_request(
                "INVALID_AVATAR_IMAGE",
                "Tệp tải lên không phải ảnh PNG, JPEG hoặc WebP hợp lệ.",
                error_key="error.profile.invalidAvatarImage",
            )
        normalized_b64 = base64.b64encode(raw_bytes).decode("ascii")
        return f"data:{detected_mime};base64,{normalized_b64}"

    raise bad_request(
        "INVALID_AVATAR_IMAGE",
        "Định dạng ảnh đại diện không hợp lệ.",
        error_key="error.profile.invalidAvatarImage",
    )


def resolve_avatar_url(uid: str, raw_avatar: str | None) -> str | None:
    if not raw_avatar:
        return None
    if raw_avatar.startswith("char:"):
        slug = raw_avatar[5:].strip()
        return f"/characters/{slug}.png" if slug else None
    if raw_avatar.startswith("data:image/"):
        digest = hashlib.sha256(raw_avatar.encode("ascii", errors="ignore")).hexdigest()[:10]
        return f"/api/users/{uid}/avatar?v={digest}"
    return None


def decode_data_avatar(raw_avatar: str | None) -> tuple[bytes, str] | None:
    if not raw_avatar or not raw_avatar.startswith("data:image/"):
        return None
    match = DATA_URL_RE.match(raw_avatar)
    if not match:
        return None
    try:
        raw_bytes = base64.b64decode(re.sub(r"\s+", "", match.group(2)), validate=True)
    except (binascii.Error, ValueError):
        return None
    mime = _detect_image_mime(raw_bytes) or match.group(1)
    return (raw_bytes, mime)
