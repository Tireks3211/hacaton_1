from fastapi import FastAPI, Response
from fastapi.middleware.cors import CORSMiddleware
from app.database import engine, session_local
from app.models import Base, AppState
from app.routers import auth, users, admin, requests, warehouse, importer, locations, products, stock, voice

app = FastAPI(title='Smart Warehouse API', version='2.0.0', description='Центральный сервер Smart Warehouse')
app.add_middleware(
    CORSMiddleware,
    # Desktop file://, Capacitor Android WebView, local development and private LAN clients only.
    allow_origins=['null', 'capacitor://localhost', 'http://localhost', 'https://localhost'],
    allow_origin_regex=r'^https?://(?:localhost|127\\.0\\.0\\.1|192\\.168(?:\\.\\d{1,3}){2}|10(?:\\.\\d{1,3}){3}|172\\.(?:1[6-9]|2\\d|3[01])(?:\\.\\d{1,3}){2})(?::\\d+)?
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(requests.router)
app.include_router(admin.router)
app.include_router(warehouse.router)
app.include_router(importer.router)
app.include_router(locations.router)
app.include_router(products.router)
app.include_router(stock.router)
app.include_router(voice.router)

@app.on_event('startup')
def startup():
    Base.metadata.create_all(bind=engine)
    db = session_local()
    try:
        if db.get(AppState, 1) is None:
            db.add(AppState(id=1, version=1))
            db.commit()
    finally:
        db.close()

@app.get('/')
def root():
    return {'service': 'Smart Warehouse API', 'docs': '/docs', 'health': '/health'}

@app.get('/health')
def health():
    return {'status': 'ok'}

@app.get('/favicon.ico', include_in_schema=False)
def favicon():
    return Response(status_code=204)
,
    allow_credentials=True,
    allow_methods=['*'],
    allow_headers=['*'],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(requests.router)
app.include_router(admin.router)
app.include_router(warehouse.router)
app.include_router(importer.router)
app.include_router(locations.router)
app.include_router(products.router)
app.include_router(stock.router)
app.include_router(voice.router)

@app.on_event('startup')
def startup():
    Base.metadata.create_all(bind=engine)
    db = session_local()
    try:
        if db.get(AppState, 1) is None:
            db.add(AppState(id=1, version=1))
            db.commit()
    finally:
        db.close()

@app.get('/')
def root():
    return {'service': 'Smart Warehouse API', 'docs': '/docs', 'health': '/health'}

@app.get('/health')
def health():
    return {'status': 'ok'}

@app.get('/favicon.ico', include_in_schema=False)
def favicon():
    return Response(status_code=204)
