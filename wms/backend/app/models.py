import uuid
from datetime import datetime
from sqlalchemy import String, Integer, ForeignKey, DateTime, UniqueConstraint, Boolean, Text, Index, text, CheckConstraint
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship

class Base(DeclarativeBase):
    pass

class Role(Base):
    __tablename__ = 'roles'
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    name: Mapped[str] = mapped_column(String(64), nullable=False)
    users: Mapped[list['User']] = relationship(back_populates='role')
    permissions: Mapped[list['RolePermission']] = relationship(back_populates='role', cascade='all, delete-orphan')

class User(Base):
    __tablename__ = 'users'
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    login: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(128), nullable=False)
    role_id: Mapped[int] = mapped_column(ForeignKey('roles.id'), nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    theme: Mapped[str] = mapped_column(String(16), default='light')
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    role: Mapped[Role] = relationship(back_populates='users')

class RolePermission(Base):
    __tablename__ = 'role_permissions'
    __table_args__ = (UniqueConstraint('role_id', 'permission'),)
    id: Mapped[int] = mapped_column(primary_key=True)
    role_id: Mapped[int] = mapped_column(ForeignKey('roles.id'), nullable=False)
    permission: Mapped[str] = mapped_column(String(64), nullable=False)
    role: Mapped[Role] = relationship(back_populates='permissions')

class Product(Base):
    __tablename__ = 'products'
    id: Mapped[str] = mapped_column('id', String(32), primary_key=True)
    sku: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(128), nullable=False)
    category: Mapped[str | None] = mapped_column(String(64))
    unit: Mapped[str] = mapped_column(String(16), default='шт.')
    barcode: Mapped[str] = mapped_column(String(32), unique=True, index=True, nullable=False)
    barcode_type: Mapped[str] = mapped_column(String(16), default='EAN-13')
    barcode_scope: Mapped[str] = mapped_column(String(32), default='INTERNAL_TEST_ONLY')
    description: Mapped[str] = mapped_column(Text, default='')

class Location(Base):
    __tablename__ = 'locations'
    __table_args__ = (CheckConstraint('capacity > 0', name='ck_locations_capacity_positive'),)
    id: Mapped[str] = mapped_column('id', String(32), primary_key=True)
    zone: Mapped[str] = mapped_column(String(8), default='A')
    aisle: Mapped[int] = mapped_column(Integer, default=1)
    rack: Mapped[int] = mapped_column(Integer, default=1)
    level: Mapped[int] = mapped_column(Integer, default=1)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    type: Mapped[str] = mapped_column(String(16), default='STORAGE')
    initial_status: Mapped[str] = mapped_column(String(16), default='EMPTY')

class Stock(Base):
    __tablename__ = 'stock'
    __table_args__ = (UniqueConstraint('product_id', 'location_id', 'lot'), CheckConstraint('qty >= 0', name='ck_stock_qty_nonnegative'))
    id: Mapped[int] = mapped_column(primary_key=True)
    product_id: Mapped[str] = mapped_column(ForeignKey('products.id'), nullable=False, index=True)
    location_id: Mapped[str] = mapped_column(ForeignKey('locations.id'), nullable=False, index=True)
    qty: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    lot: Mapped[str] = mapped_column(String(32), default='')
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class Task(Base):
    __tablename__ = 'tasks'
    __table_args__ = (CheckConstraint('qty > 0', name='ck_tasks_qty_positive'),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    product_id: Mapped[str] = mapped_column(ForeignKey('products.id'), nullable=False)
    source: Mapped[str | None] = mapped_column(ForeignKey('locations.id'))
    target: Mapped[str | None] = mapped_column(ForeignKey('locations.id'))
    qty: Mapped[int] = mapped_column(Integer, nullable=False)
    actual_qty: Mapped[int | None] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(20), default='waiting', nullable=False)
    title: Mapped[str] = mapped_column(String(160), default='')
    assigned_to: Mapped[str | None] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    done_at: Mapped[datetime | None] = mapped_column(DateTime)

class Operation(Base):
    __tablename__ = 'operations'
    __table_args__ = (Index('uq_operations_done_key', 'idempotency_key', unique=True, sqlite_where=text("status = 'done'"), postgresql_where=text("status = 'done'")), CheckConstraint("status IN ('done', 'error')", name='ck_operations_status'))
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    time: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, nullable=False)
    task_id: Mapped[int | None] = mapped_column(ForeignKey('tasks.id'))
    type: Mapped[str] = mapped_column(String(32), nullable=False)
    product_id: Mapped[str | None] = mapped_column(ForeignKey('products.id'))
    source: Mapped[str | None] = mapped_column(String(32))
    target: Mapped[str | None] = mapped_column(String(32))
    qty: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(16), nullable=False)  # done / error
    message: Mapped[str] = mapped_column(Text, default='')
    operator: Mapped[str] = mapped_column(String(128), default='')
    operator_id: Mapped[str | None] = mapped_column(ForeignKey('users.id'))
    idempotency_key: Mapped[str | None] = mapped_column(String(100))

class AppState(Base):
    __tablename__ = 'app_state'
    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    version: Mapped[int] = mapped_column(Integer, nullable=False, default=1)

class UserRequest(Base):
    __tablename__ = 'user_requests'
    request_id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    author_id: Mapped[str] = mapped_column(ForeignKey('users.id'))
    subject: Mapped[str] = mapped_column(String(128))
    body: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default='open')
    admin_comment: Mapped[str] = mapped_column(Text, default='')
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime)

class DatabaseConfig(Base):
    __tablename__ = 'database_configs'
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(64), unique=True)
    description: Mapped[str] = mapped_column(Text, default='')
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
