import csv
from pathlib import Path
from app.database import session_local, engine
from app.models import Base, Role, RolePermission, User, Product, Location, Stock, AppState, DatabaseConfig
from app.security import hash_password
from app.config import settings
from app.services.barcodes import canonicalize_ean13

ROLES = {
    'admin': ['admin.users', 'admin.requests', 'admin.databases', 'admin.upload', 'warehouse.read', 'warehouse.manage', 'catalog.manage', 'tasks.create', 'tasks.read', 'tasks.execute', 'inventory.read', 'map.read', 'journal.read', 'scan.use'],
    'operator': ['warehouse.read', 'tasks.create', 'tasks.read', 'inventory.read', 'map.read', 'journal.read'],
    'storekeeper': ['tasks.read', 'tasks.execute', 'inventory.read', 'scan.use', 'journal.read'],
}

def read_csv(filename):
    path = Path(settings.data_dir) / filename
    if not path.exists(): return []
    with path.open('r', encoding='utf-8-sig', newline='') as f:
        return list(csv.DictReader(f))

def seed_all(db):
    for code, permissions in ROLES.items():
        role = db.query(Role).filter_by(code=code).first()
        if role is None:
            role = Role(code=code, name={'admin':'Администратор','operator':'Оператор','storekeeper':'Кладовщик'}[code]); db.add(role); db.flush()
        current = {p.permission for p in role.permissions}
        for permission in permissions:
            if permission not in current: db.add(RolePermission(role_id=role.id, permission=permission))

    demo_users = [('admin','admin123','Администратор','admin'), ('operator','operator123','Оператор склада','operator'), ('storekeeper','store123','Кладовщик','storekeeper')]
    for login, password, name, role_code in demo_users:
        if not db.query(User).filter_by(login=login).first():
            role = db.query(Role).filter_by(code=role_code).first()
            db.add(User(login=login, password_hash=hash_password(password), full_name=name, role_id=role.id))

    # Import the official dataset once. Do not seed tasks or operations: jury scenarios start clean.
    if db.query(Product).count() == 0:
        for r in read_csv('products.csv'):
            db.add(Product(id=r['product_id'], sku=r['sku'], name=r['product_name'], category=r.get('category'), unit=r.get('unit') or 'шт.',
                           barcode=canonicalize_ean13(r.get('barcode') or ''), barcode_type=r.get('barcode_type') or 'EAN-13',
                           barcode_scope=r.get('barcode_scope') or 'INTERNAL_TEST_ONLY', description=r.get('description') or ''))
    if db.query(Location).count() == 0:
        for r in read_csv('locations.csv'):
            db.add(Location(id=r['location_id'], zone=r['zone'], aisle=int(r['aisle']), rack=int(r['rack']), level=int(r['level']),
                            capacity=int(r['capacity_units']), type=r['location_type'], initial_status=r.get('initial_status') or 'EMPTY'))
    db.flush()
    if db.query(Stock).count() == 0:
        for r in read_csv('inventory_initial.csv'):
            if db.get(Product, r['product_id']) and db.get(Location, r['location_id']):
                db.add(Stock(product_id=r['product_id'], location_id=r['location_id'], qty=int(r['quantity']), lot=r.get('lot') or ''))
    if db.get(AppState, 1) is None: db.add(AppState(id=1, version=1))
    if not db.query(DatabaseConfig).filter_by(name='Основная база склада').first():
        db.add(DatabaseConfig(name='Основная база склада', description='Основная база данных склада', is_active=True))
    db.commit()

if __name__ == '__main__':
    Base.metadata.create_all(engine)
    db = session_local()
    try:
        seed_all(db)
        print('База данных инициализирована. Демо-пользователи: admin / operator / storekeeper.')
    finally: db.close()
