from app.api.deps import AuthenticationRequired
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.api.auth import router as auth_router
from app.api.users import router as users_router

from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings

app = FastAPI(title="Mini-Spotify API")

# Разрешаем межсайтовые запросы только от настроенного Frontend.
# При размещении React и FastAPI под одним адресом CORS не нужен.
if settings.frontend_origin:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            settings.frontend_origin.rstrip("/")
        ],
        allow_credentials=True,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

app.include_router(auth_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(
    _request: Request,
    _exc: RequestValidationError,
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content={
            "code": "validation_error",
            "message": "Invalid request data",
        },
    )


@app.exception_handler(AuthenticationRequired)
async def authentication_exception_handler(
    _request: Request,
    _exc: AuthenticationRequired,
) -> JSONResponse:
    # Возвращаем ошибку в формате, согласованном с OpenAPI.
    return JSONResponse(
        status_code=401,
        content={
            "code": "unauthorized",
            "message": "Authentication required",
        },
        headers={
            "WWW-Authenticate": "Bearer",
        },
    )


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}