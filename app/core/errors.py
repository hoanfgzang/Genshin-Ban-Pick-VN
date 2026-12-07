from __future__ import annotations

from typing import Any

from fastapi import HTTPException, status


class AppError(HTTPException):
    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        *,
        error_key: str | None = None,
        params: dict[str, Any] | None = None,
    ):
        detail: dict[str, Any] = {"code": code, "message": message}
        if error_key:
            detail["errorKey"] = error_key
        if params:
            detail["params"] = params
        super().__init__(status_code=status_code, detail=detail)
        self.code = code
        self.message = message
        self.error_key = error_key
        self.params = params


def unauthorized(
    message: str = "Vui lòng đăng nhập để tiếp tục.",
    *,
    error_key: str | None = "error.unauthorized",
    params: dict[str, Any] | None = None,
) -> AppError:
    return AppError(
        status.HTTP_401_UNAUTHORIZED,
        "UNAUTHORIZED",
        message,
        error_key=error_key,
        params=params,
    )


def forbidden(
    message: str = "Chỉ Admin mới có quyền thực hiện thao tác này.",
    *,
    error_key: str | None = "error.forbiddenAdmin",
    params: dict[str, Any] | None = None,
) -> AppError:
    return AppError(
        status.HTTP_403_FORBIDDEN,
        "FORBIDDEN",
        message,
        error_key=error_key,
        params=params,
    )


def bad_request(
    code: str,
    message: str,
    *,
    error_key: str | None = None,
    params: dict[str, Any] | None = None,
) -> AppError:
    return AppError(
        status.HTTP_400_BAD_REQUEST,
        code,
        message,
        error_key=error_key,
        params=params,
    )


def not_found(
    code: str,
    message: str,
    *,
    error_key: str | None = None,
    params: dict[str, Any] | None = None,
) -> AppError:
    return AppError(
        status.HTTP_404_NOT_FOUND,
        code,
        message,
        error_key=error_key,
        params=params,
    )


def conflict(
    code: str,
    message: str,
    *,
    error_key: str | None = None,
    params: dict[str, Any] | None = None,
) -> AppError:
    return AppError(
        status.HTTP_409_CONFLICT,
        code,
        message,
        error_key=error_key,
        params=params,
    )


def too_many_requests(
    code: str,
    message: str,
    *,
    error_key: str | None = None,
    params: dict[str, Any] | None = None,
) -> AppError:
    return AppError(
        status.HTTP_429_TOO_MANY_REQUESTS,
        code,
        message,
        error_key=error_key,
        params=params,
    )
