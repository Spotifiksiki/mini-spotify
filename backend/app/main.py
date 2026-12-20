from contextlib import asynccontextmanager

from app.api.deps import AuthenticationRequired
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from app.api.catalog import router as catalog_router
from app.api.streaming import router as streaming_router
from app.api.recommendations import router as recommendations_router
from app.api.ai_similarity import router as ai_similarity_router
from app.api.ai_for_you import router as ai_for_you_router
from app.api.ai_search import router as ai_search_router

from app.api.auth import router as auth_router
from app.api.users import router as users_router
from app.api.playlists import router as playlists_router
from app.api.favorites import router as favorites_router
from app.api.listening import router as listening_router
from app.api.errors import ApiProblem, api_problem_handler

from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware

from app.core.config import settings
from app.core.tokens import get_jwt_secret


@asynccontextmanager
async def lifespan(_app: FastAPI):
    get_jwt_secret()
    yield


app = FastAPI(title="Mini-Spotify API", lifespan=lifespan)

app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=[host.strip() for host in settings.backend_trusted_hosts.split(",") if host.strip()],
)

# Разрешаем межсайтовые запросы только от настроенного Frontend.
# При размещении React и FastAPI под одним адресом CORS не нужен.
if settings.frontend_origin:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            settings.frontend_origin.rstrip("/")
        ],
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        expose_headers=["Accept-Ranges", "Content-Length", "Content-Range"],
        allow_headers=["Authorization", "Content-Type", "Range"],
    )

app.include_router(auth_router, prefix="/api/v1")
app.include_router(users_router, prefix="/api/v1")
app.include_router(catalog_router, prefix="/api/v1")
app.include_router(streaming_router, prefix="/api/v1")
app.include_router(playlists_router, prefix="/api/v1")
app.include_router(favorites_router, prefix="/api/v1")
app.include_router(listening_router, prefix="/api/v1")
app.add_exception_handler(ApiProblem, api_problem_handler)
app.include_router(recommendations_router, prefix="/api/v1")
app.include_router(ai_similarity_router, prefix="/api/v1")
app.include_router(ai_for_you_router, prefix="/api/v1")
app.include_router(ai_search_router, prefix="/api/v1")
app.mount("/covers", StaticFiles(directory=settings.covers_root, check_dir=False), name="covers")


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
