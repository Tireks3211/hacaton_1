from datetime import datetime
import asyncio
import json
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session
from sqlalchemy import select
from app.database import get_db, session_local
from app.deps import get_current_user, require_permission
from app.security import decode_token
from app.models import Product, Location, Stock, Task, Operation, AppState, User
from app.services.catalog import product_by_code, location_contents
from app.services.tasks import create_task, start_task, confirm_task, BusinessError
from app.services.sync import hub

router = APIRouter(tags=['warehouse'])

def _dt(value): return value.isoformat() if value else None

def _product(p):
    return {'id': p.id, 'sku': p.sku, 'name': p.name, 'category': p.category, 'unit': p.unit, 'barcode': p.barcode}

def _location(l):
    return {'id': l.id, 'zone': l.zone, 'aisle': l.aisle, 'rack': l.rack, 'level': l.level,
            'capacity': l.capacity, 'type': l.type, 'initialStatus': l.initial_status}

def _task(t, db):
    p = db.get(Product, t.product_id)
    return {'id': t.id, 'taskId': t.id, 'type': t.type, 'taskType': t.type, 'productId': t.product_id, 'product': _product(p) if p else None,
            'source': t.source, 'target': t.target, 'sourceLocationId': t.source, 'targetLocationId': t.target,
            'qty': t.qty, 'plannedQuantity': t.qty, 'actualQty': t.actual_qty, 'actualQuantity': t.actual_qty,
            'status': t.status, 'title': t.title, 'assignedTo': t.assigned_to,
            'createdAt': _dt(t.created_at), 'doneAt': _dt(t.done_at)}

def _operation(o, db):
    p = db.get(Product, o.product_id) if o.product_id else None
    task = db.get(Task, o.task_id) if o.task_id else None
    return {'id': o.id, 'operationId': o.id, 'time': _dt(o.time), 'confirmedAt': _dt(o.time),
            'taskId': o.task_id, 'type': o.type, 'operationType': o.type,
            'productId': o.product_id, 'sku': p.sku if p else None, 'productName': p.name if p else None,
            'source': o.source, 'target': o.target, 'sourceLocationId': o.source, 'targetLocationId': o.target,
            'qty': o.qty, 'plannedQuantity': task.qty if task else o.qty, 'actualQuantity': o.qty,
            'status': o.status, 'result': 'ok' if o.status == 'done' else 'rejected',
            'message': o.message, 'operator': o.operator, 'operatorId': o.operator_id, 'idempotencyKey': o.idempotency_key}

def _ok(data, **extra): return {'ok': True, 'data': data, **extra}
def _fail(message, kind=None):
    result = {'ok': False, 'error': message}
    if kind: result['kind'] = kind
    return result

@router.get('/snapshot')
def snapshot(db: Session = Depends(get_db), user=Depends(get_current_user)):
    state = db.get(AppState, 1)
    products = db.query(Product).order_by(Product.sku).all()
    locations = db.query(Location).order_by(Location.id).all()
    stock = db.query(Stock).filter(Stock.qty > 0).all()
    tasks = db.query(Task).order_by(Task.created_at.desc()).all()
    operations = db.query(Operation).order_by(Operation.time.desc()).all()
    return {'version': state.version if state else 1,
            'products': [_product(x) for x in products], 'locations': [_location(x) for x in locations],
            'stock': [{'productId': x.product_id, 'locationId': x.location_id, 'qty': x.qty, 'lot': x.lot} for x in stock],
            'tasks': [_task(x, db) for x in tasks], 'operations': [_operation(x, db) for x in operations]}

@router.post('/tasks')
async def post_task(payload: dict, db: Session = Depends(get_db), user=Depends(require_permission('tasks.create'))):
    try:
        task = create_task(db, payload, user.full_name)
        await hub.publish()
        return _ok(_task(task, db))
    except BusinessError as exc:
        db.rollback(); return _fail(str(exc))

@router.post('/tasks/{task_id}/start')
async def post_start(task_id: int, db: Session = Depends(get_db), user=Depends(require_permission('tasks.execute'))):
    try:
        task, duplicate = start_task(db, task_id)
        if not duplicate: await hub.publish()
        return _ok(_task(task, db), duplicate=duplicate) if duplicate else _ok(_task(task, db))
    except BusinessError as exc:
        db.rollback(); return _fail(str(exc))

@router.post('/scan')
def scan(payload: dict, db: Session = Depends(get_db), user=Depends(get_current_user)):
    code = str(payload.get('code', '')).strip()
    expected_id = payload.get('expectedProductId')
    product = product_by_code(db, code)
    if not product: return _fail('Код не найден', 'unknown')
    if expected_id and product.id != expected_id:
        return {'ok': False, 'kind': 'mismatch', 'error': 'Отсканирован другой товар', 'product': _product(product)}
    return {'ok': True, 'product': _product(product)}

@router.post('/tasks/{task_id}/confirm')
async def post_confirm(task_id: int, payload: dict, db: Session = Depends(get_db), user=Depends(require_permission('tasks.execute'))):
    try:
        task, duplicate = confirm_task(db, task_id, payload.get('qty'), payload.get('code', ''), payload.get('operator') or user.full_name, str(user.id))
        if not duplicate: await hub.publish()
        return _ok(_task(task, db), duplicate=True) if duplicate else _ok(_task(task, db))
    except BusinessError as exc:
        db.rollback(); await hub.publish(); return _fail(str(exc))

@router.get('/journal')
def journal(db: Session = Depends(get_db), user=Depends(require_permission('journal.read'))):
    rows = db.query(Operation).order_by(Operation.time.desc()).all()
    return _ok([_operation(x, db) for x in rows])

@router.websocket('/ws')
async def websocket_endpoint(websocket: WebSocket):
    # Browser WebSocket API cannot attach Authorization headers, so authenticate
    # with the first frame before registering this socket for warehouse updates.
    await websocket.accept()
    try:
        raw_auth_message = await asyncio.wait_for(websocket.receive_text(), timeout=10)
        try:
            auth_message = json.loads(raw_auth_message)
        except (TypeError, ValueError):
            auth_message = None
        token = auth_message.get('token') if isinstance(auth_message, dict) and auth_message.get('type') == 'auth' else None
        claims = decode_token(token) if isinstance(token, str) else None
        if not claims or not claims.get('sub'):
            await websocket.close(code=4401, reason='Требуется авторизация')
            return
        db = session_local()
        try:
            user = db.get(User, claims.get('sub'))
            if user is None or not user.is_active:
                await websocket.close(code=4401, reason='Пользователь не найден или отключён')
                return
        finally:
            db.close()

        await hub.connect(websocket, accepted=True)
        await websocket.send_json({'type': 'ready'})
        while True:
            await websocket.receive_text()
    except asyncio.TimeoutError:
        await websocket.close(code=4408, reason='Тайм-аут авторизации')
    except WebSocketDisconnect:
        hub.disconnect(websocket)

