"""API событий прослушивания с авторизацией по контракту docs/openapi.yaml."""
from typing import Annotated

from fastapi import APIRouter, Query, Response

from app.api.deps import CurrentUser, Db
from app.schemas.auth import ApiError
from app.schemas.listening import (
    ListeningEventPage, ListeningEventResponse, ListeningEventWrite,
)
from app.services import listening as service


router = APIRouter(
    tags=["Listening"],
    responses={401: {"model": ApiError}, 422: {"model": ApiError}},
)


@router.post(
    "/listening-events",
    response_model=ListeningEventResponse,
    status_code=201,
    operation_id="recordListeningEvent",
    responses={
        200: {"model": ListeningEventResponse},
        404: {"model": ApiError},
        409: {"model": ApiError},
    },
)
def record_listening_event(
    payload: ListeningEventWrite,
    db: Db,
    user: CurrentUser,
    response: Response,
) -> ListeningEventResponse:
    event, created = service.record_event(db, user.id, payload)
    response.status_code = 201 if created else 200
    return ListeningEventResponse.model_validate(event)


@router.get(
    "/users/me/listening-history",
    response_model=ListeningEventPage,
    operation_id="listListeningHistory",
)
def list_listening_history(
    db: Db,
    user: CurrentUser,
    page: Annotated[int, Query(ge=1)] = 1,
    page_size: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ListeningEventPage:
    events, total = service.list_history(db, user.id, page, page_size)
    return ListeningEventPage(
        items=[ListeningEventResponse.model_validate(event) for event in events],
        page=page,
        page_size=page_size,
        total=total,
    )
