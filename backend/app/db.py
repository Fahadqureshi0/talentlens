import os, datetime as dt
from typing import Optional
from sqlalchemy import create_engine, ForeignKey, Text, String, inspect, text
from sqlalchemy.dialects.mysql import LONGTEXT
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship, sessionmaker

LT = Text().with_variant(LONGTEXT(), "mysql")  # long resume text on MySQL

url = os.getenv("DATABASE_URL", "sqlite:///./talentlens.db")
for old in ("postgres://", "postgresql://"):  # Supabase gives these; use the psycopg 3 driver
    if url.startswith(old):
        url = url.replace(old, "postgresql+psycopg://", 1)

if url.startswith("sqlite"):
    engine = create_engine(url, connect_args={"check_same_thread": False})
else:
    options = dict(
        pool_pre_ping=True,
        pool_size=int(os.getenv("DB_POOL_SIZE", "10")),
        max_overflow=int(os.getenv("DB_MAX_OVERFLOW", "20")),
        pool_recycle=1800,
    )
    if url.startswith("postgresql"):
        # prepare_threshold=None lets this work with the Supabase pooler (pgbouncer, port 6543)
        options["connect_args"] = {"prepare_threshold": None}
    engine = create_engine(url, **options)

Session = sessionmaker(engine, expire_on_commit=False)


def now():
    return dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)


class Base(DeclarativeBase):
    type_annotation_map = {str: String(255)}  # MySQL needs VARCHAR lengths


class Job(Base):
    __tablename__ = "jobs"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[str] = mapped_column(index=True)
    title: Mapped[str]
    description: Mapped[str] = mapped_column(LT)
    created: Mapped[dt.datetime] = mapped_column(default=now)
    requirements = relationship("Requirement", cascade="all, delete-orphan", order_by="Requirement.id")
    candidates = relationship("Candidate", cascade="all, delete-orphan")


class Requirement(Base):
    __tablename__ = "requirements"
    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), index=True)
    text: Mapped[str]
    importance: Mapped[str]  # must | nice


class Candidate(Base):
    __tablename__ = "candidates"
    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), index=True)
    user_id: Mapped[str] = mapped_column(index=True)
    filename: Mapped[str]
    source: Mapped[str] = mapped_column(default="resume")  # resume | github
    meta: Mapped[str] = mapped_column(LT, default="{}")  # json: github login, avatar, url ...
    text: Mapped[str] = mapped_column(LT, default="")
    text_hash: Mapped[str] = mapped_column(default="")
    # waiting -> queued -> running -> done | failed
    status: Mapped[str] = mapped_column(default="queued", index=True)
    error: Mapped[str] = mapped_column(default="")
    score: Mapped[float] = mapped_column(default=0.0)
    shortlisted: Mapped[bool] = mapped_column(default=False)
    note: Mapped[str] = mapped_column(default="")
    questions: Mapped[str] = mapped_column(LT, default="{}")
    run_info: Mapped[str] = mapped_column(default="")  # model / prompt version
    created: Mapped[Optional[dt.datetime]] = mapped_column(default=now)
    claimed_at: Mapped[Optional[dt.datetime]] = mapped_column(default=None)
    verdicts = relationship("Verdict", cascade="all, delete-orphan")


class Verdict(Base):
    __tablename__ = "verdicts"
    id: Mapped[int] = mapped_column(primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), index=True)
    requirement_id: Mapped[int]
    model_status: Mapped[str]  # what the LLM said (never overwritten)
    status: Mapped[str]  # after quote check
    quote: Mapped[str] = mapped_column(LT, default="")
    reason: Mapped[str] = mapped_column(LT, default="")
    verified: Mapped[bool] = mapped_column(default=False)
    override: Mapped[str] = mapped_column(default="")
    override_note: Mapped[str] = mapped_column(default="")


class PoolResume(Base):
    __tablename__ = "pool_resumes"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[str] = mapped_column(index=True)
    filename: Mapped[str]
    text: Mapped[str] = mapped_column(LT, default="")
    text_hash: Mapped[str] = mapped_column(default="")
    status: Mapped[str] = mapped_column(default="queued", index=True)
    error: Mapped[str] = mapped_column(default="")
    roles: Mapped[str] = mapped_column(LT, default="[]")  # [{role, quote, reason}] verified
    claimed_at: Mapped[Optional[dt.datetime]] = mapped_column(default=None)


class BiasCheck(Base):
    __tablename__ = "bias_checks"
    id: Mapped[int] = mapped_column(primary_key=True)
    job_id: Mapped[int] = mapped_column(ForeignKey("jobs.id"), index=True)
    user_id: Mapped[str] = mapped_column(index=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"))
    kind: Mapped[str]  # bias (original vs masked) | noise (run 1 vs run 2)
    original: Mapped[float]
    masked: Mapped[float]
    created: Mapped[dt.datetime] = mapped_column(default=now)


# Columns added after the first version. create_all() does not add columns to old tables.
NEW_COLUMNS = {
    "candidates": {
        "source": "VARCHAR(255) DEFAULT 'resume'",
        "meta": "TEXT",
        "created": "TIMESTAMP",
        "claimed_at": "TIMESTAMP",
    },
    "pool_resumes": {"claimed_at": "TIMESTAMP"},
}


def ensure_columns():
    inspector = inspect(engine)
    with engine.begin() as conn:
        for table, columns in NEW_COLUMNS.items():
            if not inspector.has_table(table):
                continue
            have = {c["name"] for c in inspector.get_columns(table)}
            for name, ddl in columns.items():
                if name not in have:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {ddl}"))


def init():
    Base.metadata.create_all(engine)
    ensure_columns()
