from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import field_validator

from .auth import CamelModel

FeedbackStatus = Literal["new", "read", "acknowledged"]


class CreateFeedbackRequest(CamelModel):
    title: str
    content: str

    @field_validator("title")
    @classmethod
    def validate_title(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 3 or len(s) > 120:
            raise ValueError("Tiêu đề góp ý cần từ 3 đến 120 ký tự.")
        return s

    @field_validator("content")
    @classmethod
    def validate_content(cls, v: str) -> str:
        s = v.strip()
        if len(s) < 10 or len(s) > 2000:
            raise ValueError("Nội dung góp ý cần từ 10 đến 2000 ký tự.")
        return s


class FeedbackSubmittedResponse(CamelModel):
    id: str
    created_at: datetime


class FeedbackAdminItem(CamelModel):
    id: str
    user_id: str
    uid: str
    display_name: str
    title: str
    content: str
    status: FeedbackStatus
    created_at: datetime
    updated_at: datetime


class UpdateFeedbackStatusRequest(CamelModel):
    status: FeedbackStatus
