from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    login: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=8)


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    password: str


class TokenResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    access_token: str
    token_type: Literal["bearer"]
    expires_in: Literal[28800]


class UserResponse(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        from_attributes=True,
    )

    id: UUID
    email: EmailStr
    login: str = Field(min_length=1, max_length=50)


class ApiError(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: Literal[
        "validation_error",
        "unauthorized",
        "forbidden",
        "not_found",
        "conflict",
        "range_not_satisfiable",
        "audio_url_invalid_or_expired",
    ]

    message: str = Field(min_length=1)
