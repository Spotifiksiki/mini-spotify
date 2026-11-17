from fastapi import FastAPI

app = FastAPI(title="Mini-Spotify API")


@app.get("/health")
def health_check() -> dict[str, str]:
    return {"status": "ok"}