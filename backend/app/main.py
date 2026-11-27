"""
UNNATI API + PWA host.

Single deployable service: FastAPI serves the JSON API under /api and the built
React PWA for everything else, so production is one container and one port.
"""
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .database import SessionLocal, engine
from .models import Base, SHGGroup
from .routers import allocation, auth, money, ops, orders, people, production, quality
from .seed import seed

BASE_DIR = Path(__file__).resolve().parent.parent
DIST = BASE_DIR.parent / "frontend" / "dist"

app = FastAPI(
    title="UNNATI API",
    description="Collective production and payment orchestration for women's Self-Help Groups.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

for module in (auth, people, orders, allocation, production, quality, money, ops):
    app.include_router(module.router)


@app.on_event("startup")
def startup():
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if not db.query(SHGGroup).count():
            seed(db)
    finally:
        db.close()


@app.get("/api")
def api_root():
    return {"service": "UNNATI API", "docs": "/docs", "status": "ok"}


if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")
    if (DIST / "icons").exists():
        app.mount("/icons", StaticFiles(directory=DIST / "icons"), name="icons")

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if full_path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, status_code=404)
        candidate = DIST / full_path
        if full_path and candidate.is_file():
            # hashed assets can be cached hard; the shell and worker must never be
            immutable = full_path.startswith("assets/")
            headers = (
                {"Cache-Control": "public, max-age=31536000, immutable"}
                if immutable
                else {"Cache-Control": "no-store, must-revalidate"}
            )
            return FileResponse(candidate, headers=headers)
        return FileResponse(DIST / "index.html", headers={"Cache-Control": "no-store, must-revalidate"})
else:
    @app.get("/", include_in_schema=False)
    def no_frontend():
        return JSONResponse({
            "service": "UNNATI API",
            "note": "Frontend bundle not built. Run `npm install && npm run build` in frontend/.",
            "docs": "/docs",
        })
