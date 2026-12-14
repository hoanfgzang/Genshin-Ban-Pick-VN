from __future__ import annotations

from datetime import datetime

from pydantic import Field, field_validator

from .auth import CamelModel


class CreateAnnouncementRequest(CamelModel):
    title: str = Field(min_length=2, max_length=160)
    content: str = Field(min_length=2, max_length=10000)
    version_tag: str | None = Field(default=None, max_length=32)
    is_pinned: bool = False

    @field_validator("title", "content")
    @classmethod
    def strip_required(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nội dung không được để trống.")
        return cleaned

    @field_validator("version_tag")
    @classmethod
    def strip_optional(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class UpdateAnnouncementRequest(CamelModel):
    title: str | None = Field(default=None, min_length=2, max_length=160)
    content: str | None = Field(default=None, min_length=2, max_length=10000)
    version_tag: str | None = Field(default=None, max_length=32)
    is_pinned: bool | None = None

    @field_validator("title", "content")
    @classmethod
    def strip_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Nội dung không được để trống.")
        return cleaned

    @field_validator("version_tag")
    @classmethod
    def strip_optional_tag(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class AnnouncementResponse(CamelModel):
    id: str
    title: str
    content: str
    version_tag: str | None = None
    is_pinned: bool = False
    author_user_id: str
    author_uid: str
    author_display_name: str
    created_at: datetime
    updated_at: datetime
