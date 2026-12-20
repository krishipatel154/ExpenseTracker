import os
from contextlib import asynccontextmanager
from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Date, ForeignKey, Numeric, String, create_engine, func, inspect, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, relationship, sessionmaker


def database_url() -> str:
    url = os.getenv("DATABASE_URL", "sqlite:///./expenses.db")
    # Render supplies postgres:// on some connection strings; SQLAlchemy expects postgresql://.
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url.removeprefix("postgres://")
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url.removeprefix("postgresql://")
    return url


engine = create_engine(database_url(), pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    opening_balance: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"))
    entries: Mapped[list["Entry"]] = relationship(back_populates="account")


class Entry(Base):
    __tablename__ = "entries"

    id: Mapped[int] = mapped_column(primary_key=True)
    kind: Mapped[str] = mapped_column(String(10), index=True)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    category: Mapped[str] = mapped_column(String(80))
    description: Mapped[str] = mapped_column(String(240), default="")
    entry_date: Mapped[date] = mapped_column(Date, index=True)
    account_id: Mapped[int] = mapped_column(ForeignKey("accounts.id"), index=True)
    account: Mapped[Account] = relationship(back_populates="entries")

    @property
    def account_name(self) -> str:
        return self.account.name


class EntryCreate(BaseModel):
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    category: str = Field(min_length=1, max_length=80)
    description: str = Field(default="", max_length=240)
    entry_date: date
    account_id: int


class EntryRead(EntryCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int
    kind: Literal["income", "expense"]
    account_name: str


class AccountCreate(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    opening_balance: Decimal = Field(default=Decimal("0.00"), ge=0, max_digits=12, decimal_places=2)


class AccountRead(AccountCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int
    balance: Decimal


class AccountUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    opening_balance: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)


class Summary(BaseModel):
    income: Decimal
    expenses: Decimal
    balance: Decimal


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(engine)
    # Upgrade databases created by the first version of the app without dropping records.
    with engine.begin() as connection:
        columns = {column["name"] for column in inspect(connection).get_columns("entries")}
        if "account_id" not in columns:
            connection.exec_driver_sql("ALTER TABLE entries ADD COLUMN account_id INTEGER REFERENCES accounts(id)")
        result = connection.execute(select(Account.id).order_by(Account.id).limit(1)).first()
        if result is None:
            bank_id = connection.execute(Account.__table__.insert().values(name="Bank", opening_balance=0)).inserted_primary_key[0]
            connection.execute(Account.__table__.insert().values(name="Cash", opening_balance=0))
        else:
            bank_id = result[0]
        connection.exec_driver_sql("UPDATE entries SET account_id = ? WHERE account_id IS NULL" if engine.dialect.name == "sqlite" else "UPDATE entries SET account_id = %s WHERE account_id IS NULL", (bank_id,))
    yield


app = FastAPI(title="Pocket Ledger API", version="1.0.0", lifespan=lifespan)
origins = [origin.strip() for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if origin.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])


def get_db():
    with SessionLocal() as session:
        yield session


def account_with_balance(db: Session, account: Account) -> AccountRead:
    totals = db.execute(select(Entry.kind, func.sum(Entry.amount)).where(Entry.account_id == account.id).group_by(Entry.kind)).all()
    amounts = {kind: total or Decimal("0.00") for kind, total in totals}
    balance = account.opening_balance + amounts.get("income", Decimal("0.00")) - amounts.get("expense", Decimal("0.00"))
    return AccountRead(id=account.id, name=account.name, opening_balance=account.opening_balance, balance=balance)


@app.get("/api/accounts", response_model=list[AccountRead])
def list_accounts(db: Session = Depends(get_db)):
    return [account_with_balance(db, account) for account in db.scalars(select(Account).order_by(Account.id)).all()]


@app.post("/api/accounts", response_model=AccountRead, status_code=201)
def create_account(payload: AccountCreate, db: Session = Depends(get_db)):
    if db.scalar(select(Account.id).where(func.lower(Account.name) == payload.name.lower())) is not None:
        raise HTTPException(status_code=409, detail="An account with this name already exists")
    account = Account(**payload.model_dump())
    db.add(account)
    db.commit()
    db.refresh(account)
    return account_with_balance(db, account)


@app.patch("/api/accounts/{account_id}", response_model=AccountRead)
def update_account(account_id: int, payload: AccountUpdate, db: Session = Depends(get_db)):
    account = db.get(Account, account_id)
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found")
    changes = payload.model_dump(exclude_unset=True)
    if "name" in changes and db.scalar(select(Account.id).where(func.lower(Account.name) == changes["name"].lower(), Account.id != account_id)) is not None:
        raise HTTPException(status_code=409, detail="An account with this name already exists")
    for field, value in changes.items():
        setattr(account, field, value)
    db.commit()
    db.refresh(account)
    return account_with_balance(db, account)


@app.delete("/api/accounts/{account_id}", status_code=204)
def delete_account(account_id: int, db: Session = Depends(get_db)):
    account = db.get(Account, account_id)
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found")
    if db.scalar(select(Entry.id).where(Entry.account_id == account_id).limit(1)) is not None:
        raise HTTPException(status_code=409, detail="Move or delete this account's transactions before removing it")
    db.delete(account)
    db.commit()


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/entries", response_model=list[EntryRead])
def list_entries(kind: Literal["income", "expense"] | None = None, month: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"), limit: int = Query(default=500, ge=1, le=500), db: Session = Depends(get_db)):
    query = select(Entry).order_by(Entry.entry_date.desc(), Entry.id.desc()).limit(limit)
    if kind:
        query = query.where(Entry.kind == kind)
    if month:
        try:
            year, month_number = (int(part) for part in month.split("-"))
            start = date(year, month_number, 1)
            end = date(year + (month_number == 12), 1 if month_number == 12 else month_number + 1, 1)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Month must be a valid YYYY-MM value") from exc
        query = query.where(Entry.entry_date >= start, Entry.entry_date < end)
    return db.scalars(query).all()


@app.post("/api/entries/{kind}", response_model=EntryRead, status_code=201)
def create_entry(kind: Literal["income", "expense"], payload: EntryCreate, db: Session = Depends(get_db)):
    if db.get(Account, payload.account_id) is None:
        raise HTTPException(status_code=404, detail="Account not found")
    entry = Entry(kind=kind, **payload.model_dump())
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


@app.delete("/api/entries/{entry_id}", status_code=204)
def delete_entry(entry_id: int, db: Session = Depends(get_db)):
    entry = db.get(Entry, entry_id)
    if entry is None:
        raise HTTPException(status_code=404, detail="Entry not found")
    db.delete(entry)
    db.commit()


@app.get("/api/summary", response_model=Summary)
def get_summary(month: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"), db: Session = Depends(get_db)):
    query = select(Entry.kind, func.sum(Entry.amount)).group_by(Entry.kind)
    if month:
        try:
            year, month_number = (int(part) for part in month.split("-"))
            start = date(year, month_number, 1)
            end = date(year + (month_number == 12), 1 if month_number == 12 else month_number + 1, 1)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail="Month must be a valid YYYY-MM value") from exc
        query = query.where(Entry.entry_date >= start, Entry.entry_date < end)
    totals = db.execute(query).all()
    amounts = {kind: total or Decimal("0.00") for kind, total in totals}
    income, expenses = amounts.get("income", Decimal("0.00")), amounts.get("expense", Decimal("0.00"))
    return Summary(income=income, expenses=expenses, balance=income - expenses)
