from __future__ import annotations

import hashlib
import logging
import secrets
import smtplib
import ssl
import uuid
import math
from io import BytesIO
from datetime import date, datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Annotated
from zoneinfo import ZoneInfo

import jwt
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from google import genai
from google.genai import types
from docx import Document
from pypdf import PdfReader
from pydantic import BaseModel, ConfigDict, EmailStr, Field, StrictInt
from pydantic_settings import BaseSettings, SettingsConfigDict
from pwdlib import PasswordHash
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, create_engine, select, text
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker


logger = logging.getLogger("ordly.gemini")


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    DATABASE_URL: str = "postgresql+psycopg://ordly_app:CHANGE_ME@127.0.0.1:5432/ordly"
    JWT_SECRET: str = "CHANGE_ME_TO_A_LONG_RANDOM_VALUE"
    FRONTEND_BASE_URL: str = "http://127.0.0.1:5174"
    CORS_ORIGINS: str = "http://127.0.0.1:5174"
    INVITATION_HOURS: int = 72
    PASSWORD_RESET_MINUTES: int = 30
    SMTP_HOST: str = "smtp-relay.brevo.com"
    SMTP_PORT: int = 587
    SMTP_USER: str = ""
    SMTP_PASS: str = ""
    SMTP_FROM_EMAIL: str = ""
    SMTP_FROM_NAME: str = "Ordly"
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.8-flash"


settings = Settings()
engine = create_engine(settings.DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
passwords = PasswordHash.recommended()


class Base(DeclarativeBase):
    pass


def uid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String(320), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    full_name: Mapped[str] = mapped_column(String(160))
    designation: Mapped[str] = mapped_column(String(80), default="Project Manager")
    experience_years: Mapped[int] = mapped_column(Integer, default=0)
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class Project(Base):
    __tablename__ = "projects"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    name: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(String(2000), default="")
    start_date: Mapped[str] = mapped_column(String(10))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class Membership(Base):
    __tablename__ = "project_memberships"
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    role: Mapped[str] = mapped_column(String(16), default="TEAM_MEMBER")
    skills: Mapped[list] = mapped_column(JSON, default=list)
    skills_confirmed: Mapped[bool] = mapped_column(Boolean, default=False)


class Invitation(Base):
    __tablename__ = "project_invitations"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    email: Mapped[str] = mapped_column(String(320), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    issued_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class PasswordReset(Base):
    __tablename__ = "password_resets"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    used_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class RequirementRecord(Base):
    __tablename__ = "requirements"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    text: Mapped[str] = mapped_column(String(20000))
    target_date: Mapped[str] = mapped_column(String(10))
    created_by: Mapped[str] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))


class AppMetadata(Base):
    __tablename__ = "app_metadata"
    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[str] = mapped_column(String(200))


class TaskEvent(Base):
    __tablename__ = "task_events"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    task_id: Mapped[str] = mapped_column(String(36), index=True)
    task_title: Mapped[str] = mapped_column(String(240))
    event_type: Mapped[str] = mapped_column(String(32), index=True)
    summary: Mapped[str] = mapped_column(String(500))
    actor_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    actor_name: Mapped[str] = mapped_column(String(160), default="System")
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True)


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    project_id: Mapped[str] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(240))
    description: Mapped[str] = mapped_column(String(4000), default="")
    status: Mapped[str] = mapped_column(String(32), default="TODO")
    priority: Mapped[str] = mapped_column(String(16), default="MEDIUM")
    due_date: Mapped[str | None] = mapped_column(String(10), nullable=True)
    assignee_id: Mapped[str | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    required_skills: Mapped[list] = mapped_column(JSON, default=list)
    effort_hours: Mapped[int] = mapped_column(Integer, default=0)
    dependencies: Mapped[list] = mapped_column(JSON, default=list)
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    requirement_id: Mapped[str | None] = mapped_column(ForeignKey("requirements.id", ondelete="SET NULL"), nullable=True)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


Db = Annotated[Session, Depends(get_db)]


class BootstrapIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    email: EmailStr
    password: str = Field(min_length=12, max_length=200)
    project_name: str = Field(min_length=1, max_length=160)
    project_description: str = Field(default="", max_length=2000)
    start_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class ManagerSignupIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    email: EmailStr
    password: str = Field(min_length=12, max_length=200)
    project_name: str = Field(min_length=1, max_length=160)
    project_description: str = Field(default="", max_length=2000)
    start_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class ProjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=2000)
    start_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class ForgotPasswordIn(BaseModel):
    email: EmailStr


class ResetPasswordIn(BaseModel):
    password: str = Field(min_length=12, max_length=200)


class InviteIn(BaseModel):
    email: EmailStr


class AcceptInviteIn(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    designation: str = Field(min_length=1, max_length=80)
    experience_years: StrictInt = Field(ge=0, le=100)
    skills: list[str] = Field(min_length=1, max_length=80)
    password: str = Field(min_length=12, max_length=200)


class ProfileUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    designation: str | None = Field(default=None, min_length=1, max_length=80)
    experience_years: StrictInt | None = Field(default=None, ge=0, le=100)


class ProjectSkillsUpdateIn(BaseModel):
    skills: list[str] = Field(max_length=80)


class TaskOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    title: str
    description: str
    status: str
    priority: str
    due_date: str | None
    assignee_id: str | None
    required_skills: list[str]
    effort_hours: int = 0
    dependencies: list[str] = Field(default_factory=list)
    sort_order: int = 0
    requirement_id: str | None = None


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    description: str = Field(default="", max_length=4000)
    status: str = Field(default="TODO", pattern=r"^(TODO|IN_PROGRESS|DONE|BLOCKED)$")
    priority: str = Field(default="MEDIUM", pattern=r"^(LOW|MEDIUM|HIGH|URGENT)$")
    due_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    assignee_id: str | None = None
    required_skills: list[str] = Field(default_factory=list, max_length=80)
    effort_hours: int = Field(default=0, ge=0, le=5000)
    dependencies: list[str] = Field(default_factory=list, max_length=80)
    sort_order: int = Field(default=0, ge=0)


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    assignee_id: str | None = None
    due_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    effort_hours: int | None = Field(default=None, ge=0, le=5000)


class DecomposeIn(BaseModel):
    requirements_text: str = Field(min_length=20, max_length=20000)
    target_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


MAX_REQUIREMENTS_DOCUMENT_BYTES = 10 * 1024 * 1024
MAX_REQUIREMENTS_TEXT_CHARS = 20000


def extract_docx_text(content: bytes) -> str:
    document = Document(BytesIO(content))
    parts = [paragraph.text for paragraph in document.paragraphs if paragraph.text.strip()]
    for table in document.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text.strip() for cell in row.cells if cell.text.strip()))
    return "\n".join(parts).strip()


def extract_pdf_text(content: bytes) -> str:
    reader = PdfReader(BytesIO(content))
    if reader.is_encrypted:
        raise HTTPException(status_code=422, detail="This PDF is password-protected. Upload an unlocked copy.")
    if len(reader.pages) > 100:
        raise HTTPException(status_code=413, detail="PDFs must contain 100 pages or fewer.")
    return "\n".join((page.extract_text() or "") for page in reader.pages).strip()


class DraftTask(BaseModel):
    key: str = Field(pattern=r"^[A-Za-z0-9_-]{1,24}$")
    title: str = Field(min_length=3, max_length=240)
    description: str = Field(min_length=1, max_length=4000)
    required_skills: list[str] = Field(min_length=1, max_length=20)
    effort_hours: int = Field(ge=1, le=1000)
    dependencies: list[str] = Field(default_factory=list, max_length=40)
    sequence: int = Field(ge=1, le=40)


class DraftResponse(BaseModel):
    tasks: list[DraftTask] = Field(min_length=1, max_length=40)


# Keep the provider-facing schema deliberately plain. Gemini's structured-output
# schema compiler can reject the bounded/pattern-constrained DraftTask schema as
# having too many states. The returned JSON is validated against DraftResponse
# locally immediately after generation.
class GeminiDraftTask(BaseModel):
    key: str
    title: str
    description: str
    required_skills: list[str]
    effort_hours: int
    dependencies: list[str]
    sequence: int


class GeminiDraftResponse(BaseModel):
    tasks: list[GeminiDraftTask]


class ApprovedTask(DraftTask):
    due_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class ApproveDecompositionIn(BaseModel):
    requirements_text: str = Field(min_length=20, max_length=20000)
    target_date: str = Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    tasks: list[ApprovedTask] = Field(min_length=1, max_length=40)


def token_for(user: User) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode({"sub": user.id, "iat": now, "exp": now + timedelta(hours=8)}, settings.JWT_SECRET, algorithm="HS256")


def current_user(db: Db, authorization: str | None = None) -> User:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Sign in required.")
    try:
        data = jwt.decode(authorization[7:], settings.JWT_SECRET, algorithms=["HS256"])
        user = db.get(User, data["sub"])
    except Exception:
        user = None
    if not user or not user.active:
        raise HTTPException(status_code=401, detail="Session is invalid or expired.")
    return user


from fastapi import Header


def auth_user(db: Db, authorization: Annotated[str | None, Header()] = None) -> User:
    return current_user(db, authorization)


def membership(db: Session, project_id: str, user: User) -> Membership:
    row = db.get(Membership, (project_id, user.id))
    if not row:
        raise HTTPException(status_code=403, detail="You are not a member of this project.")
    return row


def require_pm(db: Session, project_id: str, user: User) -> Membership:
    row = membership(db, project_id, user)
    if row.role != "PM":
        raise HTTPException(status_code=403, detail="Only the project manager can do this.")
    return row


def record_task_event(
    db: Session,
    task: Task,
    event_type: str,
    actor: User | None,
    summary: str,
    details: dict | None = None,
) -> None:
    db.add(TaskEvent(
        project_id=task.project_id,
        task_id=task.id,
        task_title=task.title,
        event_type=event_type,
        summary=summary,
        actor_id=actor.id if actor else None,
        actor_name=actor.full_name if actor else "System",
        details=details or {},
    ))


def invitation_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def ordered_draft(tasks: list[DraftTask]) -> list[DraftTask]:
    by_key = {task.key: task for task in tasks}
    if len(by_key) != len(tasks):
        raise HTTPException(status_code=422, detail="Generated tasks contain duplicate keys.")
    for task in tasks:
        if task.key in task.dependencies or any(dep not in by_key for dep in task.dependencies):
            raise HTTPException(status_code=422, detail="Generated task dependencies are invalid.")
    remaining = {task.key: set(task.dependencies) for task in tasks}
    result: list[DraftTask] = []
    while remaining:
        ready = sorted(
            (key for key, deps in remaining.items() if not deps),
            key=lambda key: (by_key[key].sequence, key),
        )
        if not ready:
            raise HTTPException(status_code=422, detail="Generated task dependencies contain a cycle.")
        for key in ready:
            result.append(by_key[key])
            remaining.pop(key)
            for deps in remaining.values():
                deps.discard(key)
    return result


def add_workdays(start: date, count: int) -> date:
    current = start
    days_left = max(1, count)
    while current.weekday() >= 5:
        current += timedelta(days=1)
    days_left -= 1
    while days_left:
        current += timedelta(days=1)
        if current.weekday() < 5:
            days_left -= 1
    return current


def assign_provisional_dates(tasks: list[DraftTask], project_start: date) -> list[dict]:
    due_by_key: dict[str, date] = {}
    result = []
    for order, task in enumerate(tasks, 1):
        earliest = max((due_by_key[key] for key in task.dependencies), default=project_start)
        due = add_workdays(earliest, math.ceil(task.effort_hours / 8))
        due_by_key[task.key] = due
        result.append({**task.model_dump(), "sequence": order, "due_date": due.isoformat()})
    return result


def send_invitation(email: str, link: str, project_name: str) -> None:
    if not all([settings.SMTP_USER, settings.SMTP_PASS, settings.SMTP_FROM_EMAIL]):
        raise HTTPException(status_code=503, detail="Email is not configured on the backend.")
    msg = EmailMessage()
    msg["Subject"] = f"Invitation to join {project_name} on Ordly"
    msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
    msg["To"] = email
    msg.set_content(
        f"You have been invited to join {project_name} as a team member. "
        f"Open this one-time link to accept and complete your profile: {link}\n\n"
        f"The link expires in {settings.INVITATION_HOURS} hours and can only be used once."
    )
    context = ssl.create_default_context()
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20) as smtp:
        smtp.starttls(context=context)
        smtp.login(settings.SMTP_USER, settings.SMTP_PASS)
        smtp.send_message(msg)


def send_password_reset(email: str, link: str) -> None:
    if not all([settings.SMTP_USER, settings.SMTP_PASS, settings.SMTP_FROM_EMAIL]):
        raise RuntimeError("SMTP is not configured")
    msg = EmailMessage()
    msg["Subject"] = "Reset your Ordly password"
    msg["From"] = f"{settings.SMTP_FROM_NAME} <{settings.SMTP_FROM_EMAIL}>"
    msg["To"] = email
    msg.set_content(
        f"A password reset was requested for your Ordly account. Use this one-time link within "
        f"{settings.PASSWORD_RESET_MINUTES} minutes: {link}\n\n"
        "If you did not request this, you can ignore this email."
    )
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=20) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        smtp.login(settings.SMTP_USER, settings.SMTP_PASS)
        smtp.send_message(msg)


def create_access_token(user: User) -> dict:
    return {"access_token": token_for(user), "token_type": "bearer", "user_id": user.id, "email": user.email}


app = FastAPI(title="Ordly API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[x.strip() for x in settings.CORS_ORIGINS.split(",") if x.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    if len(settings.JWT_SECRET) < 32 or settings.JWT_SECRET == "CHANGE_ME_TO_A_LONG_RANDOM_VALUE":
        raise RuntimeError("Set JWT_SECRET to a random value of at least 32 characters in backend/.env.")
    Base.metadata.create_all(engine)
    with engine.begin() as connection:
        connection.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS effort_hours INTEGER NOT NULL DEFAULT 0"))
        connection.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS dependencies JSON NOT NULL DEFAULT '[]'"))
        connection.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0"))
        connection.execute(text("ALTER TABLE tasks ADD COLUMN IF NOT EXISTS requirement_id VARCHAR(36) REFERENCES requirements(id) ON DELETE SET NULL"))
    with SessionLocal.begin() as db:
        if not db.get(AppMetadata, "task_event_tracking_started_at"):
            db.add(AppMetadata(
                key="task_event_tracking_started_at",
                value=datetime.now(timezone.utc).isoformat(),
            ))


@app.get("/health")
def health(db: Db):
    db.execute(select(1))
    return {"ok": True, "database": "connected"}


@app.get("/auth/setup-status")
def setup_status(db: Db):
    return {"setup_complete": db.scalar(select(User.id).limit(1)) is not None}


@app.post("/auth/bootstrap")
def bootstrap(payload: BootstrapIn, db: Db):
    if db.scalar(select(User.id).limit(1)):
        raise HTTPException(status_code=409, detail="Initial setup is already complete.")
    user = User(email=str(payload.email).lower(), password_hash=passwords.hash(payload.password), full_name=payload.name.strip())
    project = Project(name=payload.project_name.strip(), description=payload.project_description.strip(), start_date=payload.start_date)
    db.add_all([user, project])
    db.flush()
    db.add(Membership(project_id=project.id, user_id=user.id, role="PM", skills=[], skills_confirmed=True))
    db.commit()
    return {**create_access_token(user), "project_id": project.id, "project_name": project.name, "role": "PM"}


@app.post("/auth/signup", status_code=201)
def manager_signup(payload: ManagerSignupIn, db: Db):
    email = str(payload.email).strip().lower()
    if db.scalar(select(User.id).where(User.email == email)):
        raise HTTPException(status_code=409, detail="An account already exists for this email. Sign in instead.")
    user = User(email=email, password_hash=passwords.hash(payload.password), full_name=payload.name.strip())
    project = Project(name=payload.project_name.strip(), description=payload.project_description.strip(), start_date=payload.start_date)
    db.add_all([user, project])
    db.flush()
    db.add(Membership(project_id=project.id, user_id=user.id, role="PM", skills=[], skills_confirmed=True))
    db.commit()
    return {**create_access_token(user), "project_id": project.id, "project_name": project.name, "role": "PM"}


@app.post("/auth/login")
def login(payload: LoginIn, db: Db):
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()))
    if not user or not passwords.verify(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    return create_access_token(user)


@app.post("/auth/forgot-password")
def forgot_password(payload: ForgotPasswordIn, db: Db):
    generic = {"message": "If an account exists for that email, a password reset link has been sent."}
    email = str(payload.email).strip().lower()
    user = db.scalar(select(User).where(User.email == email, User.active.is_(True)))
    if not user:
        return generic
    now = datetime.now(timezone.utc)
    raw = secrets.token_urlsafe(32)
    reset = PasswordReset(
        user_id=user.id,
        token_hash=invitation_hash(raw),
        expires_at=now + timedelta(minutes=settings.PASSWORD_RESET_MINUTES),
    )
    db.add(reset)
    db.commit()
    link = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/auth/reset-password?token={raw}"
    try:
        send_password_reset(email, link)
    except Exception:
        reset.used_at = datetime.now(timezone.utc)
        db.commit()
    return generic


@app.post("/auth/reset-password/{token}")
def reset_password(token: str, payload: ResetPasswordIn, db: Db):
    now = datetime.now(timezone.utc)
    reset = db.scalar(select(PasswordReset).where(PasswordReset.token_hash == invitation_hash(token)))
    if not reset or reset.used_at or reset.expires_at <= now:
        raise HTTPException(status_code=400, detail="This reset link is invalid, expired, or already used. Request another link.")
    user = db.get(User, reset.user_id)
    if not user or not user.active:
        raise HTTPException(status_code=400, detail="This reset link is invalid, expired, or already used. Request another link.")
    user.password_hash = passwords.hash(payload.password)
    reset.used_at = now
    other_resets = db.scalars(
        select(PasswordReset).where(
            PasswordReset.user_id == user.id,
            PasswordReset.id != reset.id,
            PasswordReset.used_at.is_(None),
        )
    ).all()
    for other in other_resets:
        other.used_at = now
    db.commit()
    return {"message": "Password changed. Sign in with your new password."}


@app.get("/auth/me")
def me(user: Annotated[User, Depends(auth_user)]):
    return {"id": user.id, "email": user.email, "name": user.full_name, "designation": user.designation, "experience_years": user.experience_years}


@app.patch("/auth/me/profile")
def update_profile(payload: ProfileUpdateIn, user: Annotated[User, Depends(auth_user)], db: Db):
    changes = payload.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="Enter at least one profile field to update.")
    for field, value in changes.items():
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise HTTPException(status_code=422, detail=f"{field.replace('_', ' ').title()} cannot be empty.")
        setattr(user, "full_name" if field == "name" else field, value)
    db.commit()
    db.refresh(user)
    return {"id": user.id, "email": user.email, "name": user.full_name, "designation": user.designation, "experience_years": user.experience_years}


@app.get("/projects/{project_id}/profile")
def get_project_profile(project_id: str, user: Annotated[User, Depends(auth_user)], db: Db):
    member = membership(db, project_id, user)
    return {
        "id": user.id,
        "email": user.email,
        "name": user.full_name,
        "designation": user.designation,
        "experience_years": user.experience_years,
        "skills": member.skills or [],
        "role": member.role,
    }


@app.patch("/projects/{project_id}/profile/skills")
def update_project_skills(
    project_id: str,
    payload: ProjectSkillsUpdateIn,
    user: Annotated[User, Depends(auth_user)],
    db: Db,
):
    member = membership(db, project_id, user)
    cleaned = []
    seen = set()
    for raw_skill in payload.skills:
        skill = raw_skill.strip()
        if not skill:
            continue
        if len(skill) > 80:
            raise HTTPException(status_code=422, detail="Each skill must be 80 characters or fewer.")
        normalized = skill.casefold()
        if normalized not in seen:
            cleaned.append(skill)
            seen.add(normalized)
    member.skills = cleaned
    db.commit()
    return {"skills": cleaned}


@app.get("/projects")
def list_projects(user: Annotated[User, Depends(auth_user)], db: Db):
    rows = db.execute(select(Project, Membership.role).join(Membership).where(Membership.user_id == user.id)).all()
    return [{"id": p.id, "name": p.name, "role": role} for p, role in rows]


@app.post("/projects")
def create_project(payload: ProjectIn, user: Annotated[User, Depends(auth_user)], db: Db):
    roles = db.scalars(select(Membership.role).where(Membership.user_id == user.id)).all()
    if "PM" not in roles:
        raise HTTPException(status_code=403, detail="Only a project manager can create a project.")
    project = Project(name=payload.name.strip(), description=payload.description.strip(), start_date=payload.start_date)
    db.add(project)
    db.flush()
    db.add(Membership(project_id=project.id, user_id=user.id, role="PM", skills=[], skills_confirmed=True))
    db.commit()
    return {"id": project.id, "name": project.name}


@app.post("/projects/{project_id}/invitations", status_code=201)
def invite(project_id: str, payload: InviteIn, user: Annotated[User, Depends(auth_user)], db: Db):
    require_pm(db, project_id, user)
    email = str(payload.email).lower()
    existing = db.scalar(select(Membership).join(User).where(Membership.project_id == project_id, User.email == email))
    if existing:
        raise HTTPException(status_code=409, detail="This person is already a project member.")
    now = datetime.now(timezone.utc)
    pending = db.scalar(select(Invitation).where(Invitation.project_id == project_id, Invitation.email == email, Invitation.accepted_at.is_(None), Invitation.revoked_at.is_(None), Invitation.expires_at > now))
    if pending:
        raise HTTPException(status_code=409, detail="An invitation is already pending.")
    raw = secrets.token_urlsafe(32)
    project = db.get(Project, project_id)
    row = Invitation(project_id=project_id, email=email, token_hash=invitation_hash(raw), issued_by=user.id, expires_at=now + timedelta(hours=settings.INVITATION_HOURS))
    db.add(row)
    db.flush()
    link = f"{settings.FRONTEND_BASE_URL.rstrip('/')}/invite/accept?token={raw}"
    try:
        send_invitation(email, link, project.name)
    except Exception as exc:
        db.rollback()
        if isinstance(exc, HTTPException):
            raise
        if isinstance(exc, smtplib.SMTPAuthenticationError):
            detail = f"Brevo rejected SMTP authentication (code {exc.smtp_code}). Check SMTP_USER and the active SMTP key."
        elif isinstance(exc, smtplib.SMTPRecipientsRefused):
            detail = "Brevo rejected the recipient address. Check the address and your Brevo account's recipient restrictions."
        elif isinstance(exc, smtplib.SMTPResponseException):
            detail = f"Brevo rejected the email during sending (code {exc.smtp_code}). Check that SMTP_FROM_EMAIL is an approved sender and review Brevo transactional email settings."
        elif isinstance(exc, (smtplib.SMTPConnectError, smtplib.SMTPServerDisconnected, OSError, TimeoutError)):
            detail = "Could not connect to Brevo SMTP while sending. Check network/firewall access to smtp-relay.brevo.com:587."
        else:
            detail = f"Email sending failed ({type(exc).__name__}). Check the backend configuration and Brevo transactional email settings."
        raise HTTPException(status_code=502, detail=detail) from exc
    db.commit()
    return {"id": row.id, "email": email, "project_id": project_id, "expires_at": row.expires_at}


@app.get("/invitations/{token}")
def inspect_invitation(token: str, db: Db):
    row = db.scalar(select(Invitation).where(Invitation.token_hash == invitation_hash(token)))
    now = datetime.now(timezone.utc)
    if not row or row.accepted_at or row.revoked_at or row.expires_at <= now:
        raise HTTPException(status_code=404, detail="This invitation is invalid, expired, or already used.")
    project = db.get(Project, row.project_id)
    return {"email": row.email, "project_id": project.id, "project_name": project.name, "expires_at": row.expires_at}


@app.post("/invitations/{token}/accept")
def accept_invitation(token: str, payload: AcceptInviteIn, db: Db):
    row = db.scalar(select(Invitation).where(Invitation.token_hash == invitation_hash(token)))
    now = datetime.now(timezone.utc)
    if not row or row.accepted_at or row.revoked_at or row.expires_at <= now:
        raise HTTPException(status_code=404, detail="This invitation is invalid, expired, or already used.")
    email = row.email.lower()
    user = db.scalar(select(User).where(User.email == email))
    if user:
        raise HTTPException(status_code=409, detail="An account already exists for this email. Sign in first to accept this invitation.")
    clean_skills = list(dict.fromkeys(s.strip() for s in payload.skills if s.strip()))
    if not clean_skills:
        raise HTTPException(status_code=422, detail="Add at least one skill.")
    user = User(email=email, password_hash=passwords.hash(payload.password), full_name=payload.name.strip(), designation=payload.designation.strip(), experience_years=payload.experience_years)
    db.add(user)
    db.flush()
    db.add(Membership(project_id=row.project_id, user_id=user.id, role="TEAM_MEMBER", skills=clean_skills, skills_confirmed=False))
    row.accepted_at = now
    db.commit()
    return {**create_access_token(user), "project_id": row.project_id, "role": "TEAM_MEMBER", "skills_confirmed": False}


@app.get("/projects/{project_id}/members")
def list_members(project_id: str, user: Annotated[User, Depends(auth_user)], db: Db):
    require_pm(db, project_id, user)
    rows = db.execute(select(User, Membership).join(Membership, Membership.user_id == User.id).where(Membership.project_id == project_id)).all()
    return [{"id": u.id, "name": u.full_name, "email": u.email, "designation": u.designation, "experience_years": u.experience_years, "role": m.role, "skills": m.skills, "skills_confirmed": m.skills_confirmed} for u, m in rows]


@app.get("/projects/{project_id}/workload")
def project_workload(project_id: str, user: Annotated[User, Depends(auth_user)], db: Db):
    require_pm(db, project_id, user)
    rows = db.execute(
        select(User, Membership)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.project_id == project_id, Membership.role == "TEAM_MEMBER")
        .order_by(User.full_name, User.id)
    ).all()
    workload = {
        member.id: {
            "member_id": member.id,
            "name": member.full_name,
            "designation": member.designation,
            "open_task_count": 0,
            "estimated_open_hours": 0,
            "tasks_without_estimate": 0,
        }
        for member, _ in rows
    }
    unassigned_open_tasks = 0
    tasks = db.scalars(select(Task).where(Task.project_id == project_id)).all()
    for task in tasks:
        if task.status not in {"TODO", "IN_PROGRESS", "BLOCKED"}:
            continue
        if task.assignee_id is None:
            unassigned_open_tasks += 1
            continue
        member_work = workload.get(task.assignee_id)
        if member_work is None:
            continue
        member_work["open_task_count"] += 1
        effort = task.effort_hours or 0
        if effort > 0:
            member_work["estimated_open_hours"] += effort
        else:
            member_work["tasks_without_estimate"] += 1
    return {
        "members": list(workload.values()),
        "unassigned_open_tasks": unassigned_open_tasks,
        "workload_basis": "Open tasks are TODO, IN_PROGRESS, or BLOCKED. Hours sum recorded effort estimates; tasks without an estimate are counted separately. This is not a capacity or availability measure.",
    }


@app.get("/projects/{project_id}/tasks", response_model=list[TaskOut])
def list_tasks(project_id: str, user: Annotated[User, Depends(auth_user)], db: Db):
    m = membership(db, project_id, user)
    query = select(Task).where(Task.project_id == project_id)
    if m.role != "PM":
        query = query.where(Task.assignee_id == user.id)
    return db.scalars(query.order_by(Task.sort_order, Task.due_date, Task.title)).all()


@app.get("/projects/{project_id}/reports/period")
def period_report(
    project_id: str,
    start_date: str,
    end_date: str,
    user: Annotated[User, Depends(auth_user)],
    db: Db,
):
    require_pm(db, project_id, user)
    try:
        start = date.fromisoformat(start_date)
        end = date.fromisoformat(end_date)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Use valid YYYY-MM-DD report dates.") from exc
    today = datetime.now(ZoneInfo("Asia/Karachi")).date()
    if start > end:
        raise HTTPException(status_code=422, detail="The report start date must be on or before its end date.")
    if end > today:
        raise HTTPException(status_code=422, detail="The report end date cannot be in the future.")
    tracking = db.get(AppMetadata, "task_event_tracking_started_at")
    tracking_started = datetime.fromisoformat(tracking.value) if tracking else datetime.now(timezone.utc)
    report_tz = ZoneInfo("Asia/Karachi")
    period_start = datetime.combine(start, datetime.min.time()).replace(tzinfo=report_tz).astimezone(timezone.utc)
    history_complete = period_start >= tracking_started
    if period_start < tracking_started:
        period_start = tracking_started
    period_end = datetime.combine(end + timedelta(days=1), datetime.min.time()).replace(tzinfo=report_tz).astimezone(timezone.utc)
    events = db.scalars(
        select(TaskEvent)
        .where(
            TaskEvent.project_id == project_id,
            TaskEvent.created_at >= period_start,
            TaskEvent.created_at < period_end,
        )
        .order_by(TaskEvent.created_at.desc())
    ).all()
    created_count = sum(event.event_type == "TASK_CREATED" for event in events)
    completed_count = sum(
        event.event_type == "STATUS_CHANGED" and event.details.get("new_status") == "DONE"
        for event in events
    )
    blocked_count = sum(
        event.event_type == "STATUS_CHANGED" and event.details.get("new_status") == "BLOCKED"
        for event in events
    )
    assignment_count = sum(event.event_type == "TASK_ASSIGNED" for event in events)
    deleted_count = sum(event.event_type == "TASK_DELETED" for event in events)

    return {
        "start_date": start.isoformat(),
        "end_date": end.isoformat(),
        "history_available_from": tracking_started.astimezone(report_tz).isoformat(),
        "history_complete": history_complete,
        "period_activity": {
            "tasks_created": created_count,
            "tasks_marked_done": completed_count,
            "tasks_marked_blocked": blocked_count,
            "assignment_changes": assignment_count,
            "tasks_deleted": deleted_count,
        },
        "activity": [
            {
                "task_title": event.task_title,
                "event_type": event.event_type,
                "summary": event.summary,
                "actor_name": event.actor_name,
                "occurred_at": event.created_at,
            }
            for event in events[:100]
        ],
        "activity_truncated": len(events) > 100,
    }


@app.post("/projects/{project_id}/requirements/extract")
async def extract_requirements_document(
    project_id: str,
    user: Annotated[User, Depends(auth_user)],
    db: Db,
    file: UploadFile = File(...),
):
    require_pm(db, project_id, user)
    filename = file.filename or ""
    suffix = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    if suffix not in {"pdf", "docx"}:
        raise HTTPException(status_code=415, detail="Upload a Word document (.docx) or PDF (.pdf).")
    content = await file.read(MAX_REQUIREMENTS_DOCUMENT_BYTES + 1)
    await file.close()
    if len(content) > MAX_REQUIREMENTS_DOCUMENT_BYTES:
        raise HTTPException(status_code=413, detail="The document must be 10 MB or smaller.")
    try:
        extracted = extract_pdf_text(content) if suffix == "pdf" else extract_docx_text(content)
    except HTTPException:
        raise
    except Exception as exc:
        logger.info("Requirement document extraction failed (%s).", type(exc).__name__)
        raise HTTPException(status_code=422, detail="Could not read this document. Check that it is a valid, unlocked PDF or DOCX file.") from exc
    extracted = extracted.replace("\x00", "").strip()
    if not extracted:
        raise HTTPException(status_code=422, detail="No selectable text was found. Scanned PDFs need OCR before upload.")
    if len(extracted) > MAX_REQUIREMENTS_TEXT_CHARS:
        raise HTTPException(status_code=413, detail="The extracted text exceeds the 20,000-character limit. Shorten the document and upload it again.")
    return {"filename": filename, "text": extracted, "characters": len(extracted)}


def plan_task_assignments(db: Session, project_id: str) -> dict:
    member_rows = db.execute(
        select(User, Membership)
        .join(Membership, Membership.user_id == User.id)
        .where(Membership.project_id == project_id, Membership.role == "TEAM_MEMBER")
        .order_by(User.full_name, User.id)
    ).all()
    members = [
        {
            "id": user.id,
            "name": user.full_name,
            "skills": {
                str(skill).strip().casefold()
                for skill in (membership_row.skills or [])
                if str(skill).strip()
            },
        }
        for user, membership_row in member_rows
    ]
    project_tasks = db.scalars(
        select(Task)
        .where(Task.project_id == project_id)
        .order_by(Task.sort_order, Task.due_date, Task.title, Task.id)
    ).all()
    open_statuses = {"TODO", "IN_PROGRESS", "BLOCKED"}
    workload_hours = {member["id"]: 0 for member in members}
    workload_count = {member["id"]: 0 for member in members}
    for task in project_tasks:
        if task.assignee_id in workload_hours and task.status in open_statuses:
            workload_hours[task.assignee_id] += max(task.effort_hours or 0, 0)
            workload_count[task.assignee_id] += 1

    proposed = []
    already_assigned = 0
    for task in project_tasks:
        if task.assignee_id:
            already_assigned += 1
            continue
        required = list(dict.fromkeys(
            str(skill).strip()
            for skill in (task.required_skills or [])
            if str(skill).strip()
        ))
        if not required:
            proposed.append({
                "task_id": task.id,
                "title": task.title,
                "effort_hours": task.effort_hours or 0,
                "required_skills": [],
                "assignee_id": None,
                "assignee_name": None,
                "reason": "No required skills are recorded for this task.",
            })
            continue
        normalized_required = {skill.casefold() for skill in required}
        qualified = [member for member in members if normalized_required.issubset(member["skills"])]
        if not qualified:
            proposed.append({
                "task_id": task.id,
                "title": task.title,
                "effort_hours": task.effort_hours or 0,
                "required_skills": required,
                "assignee_id": None,
                "assignee_name": None,
                "reason": "No project member has every required skill.",
            })
            continue
        selected = min(
            qualified,
            key=lambda member: (
                workload_hours[member["id"]],
                workload_count[member["id"]],
                member["name"].casefold(),
                member["id"],
            ),
        )
        proposed.append({
            "task_id": task.id,
            "title": task.title,
            "effort_hours": task.effort_hours or 0,
            "required_skills": required,
            "assignee_id": selected["id"],
            "assignee_name": selected["name"],
            "reason": "All required skills match; selected by lowest open workload.",
        })
        workload_hours[selected["id"]] += max(task.effort_hours or 0, 0)
        workload_count[selected["id"]] += 1

    planned = sum(1 for item in proposed if item["assignee_id"])
    return {
        "assignments": proposed,
        "planned_count": planned,
        "unassigned_count": len(proposed) - planned,
        "already_assigned_count": already_assigned,
    }


@app.get("/projects/{project_id}/tasks/assignment-preview")
def preview_task_assignments(
    project_id: str,
    user: Annotated[User, Depends(auth_user)],
    db: Db,
):
    require_pm(db, project_id, user)
    return plan_task_assignments(db, project_id)


@app.post("/projects/{project_id}/tasks/assign")
def apply_task_assignments(
    project_id: str,
    user: Annotated[User, Depends(auth_user)],
    db: Db,
):
    require_pm(db, project_id, user)
    plan = plan_task_assignments(db, project_id)
    assignments = {item["task_id"]: item["assignee_id"] for item in plan["assignments"] if item["assignee_id"]}
    if assignments:
        task_rows = db.scalars(select(Task).where(Task.project_id == project_id, Task.id.in_(assignments))).all()
        for task in task_rows:
            # Keep already assigned work untouched if it changed after preview.
            if task.assignee_id is None:
                task.assignee_id = assignments[task.id]
                assignee = db.get(User, task.assignee_id)
                record_task_event(
                    db,
                    task,
                    "TASK_ASSIGNED",
                    user,
                    f"Task assigned to {assignee.full_name if assignee else 'a team member'} by skill-based assignment.",
                    {"assignee_id": task.assignee_id, "source": "skill_matching"},
                )
        db.commit()
    return {
        "assigned_count": len(assignments),
        "unassigned_count": plan["unassigned_count"],
        "already_assigned_count": plan["already_assigned_count"],
    }


@app.post("/projects/{project_id}/requirements/decompose")
def decompose_requirements(
    project_id: str,
    payload: DecomposeIn,
    user: Annotated[User, Depends(auth_user)],
    db: Db,
):
    require_pm(db, project_id, user)
    if not settings.GEMINI_API_KEY:
        raise HTTPException(status_code=503, detail="Gemini is not configured. Add GEMINI_API_KEY to backend/.env and restart the backend.")
    project = db.get(Project, project_id)
    target_date = date.fromisoformat(payload.target_date)
    project_start = date.fromisoformat(project.start_date)
    prompt = (
        "Break the project manager's requirements into a clear, minimal implementation plan. "
        "Return concrete software tasks, ordered by sequence. Include dependencies only when a task "
        "cannot reasonably start before another task is complete. Use stable unique keys such as T1. "
        "Use concise titles and actionable descriptions. List practical skill labels, effort estimates "
        "in person-hours, and 1-based sequence. Do not assign people or invent requirements. "
        "Limit the plan to 40 tasks. Requirements follow:\n\n"
        f"{payload.requirements_text}"
    )
    try:
        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        response = client.models.generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=GeminiDraftResponse,
                temperature=0.2,
            ),
        )
        if not response.text:
            raise ValueError("Gemini returned an empty response.")
        generated = DraftResponse.model_validate_json(response.text)
        ordered = ordered_draft(generated.tasks)
    except HTTPException:
        raise
    except Exception as exc:
        # Do not log the submitted requirements or the API key; the SDK error gives
        # us the actionable HTTP status and provider message needed for diagnosis.
        logger.warning("Gemini task drafting failed (%s): %s", type(exc).__name__, exc)
        raise HTTPException(
            status_code=502,
            detail=f"Task draft generation failed ({type(exc).__name__}): {exc}",
        ) from exc
    scheduled = assign_provisional_dates(ordered, project_start)
    finish = max(date.fromisoformat(task["due_date"]) for task in scheduled)
    warning = None
    if finish > target_date:
        warning = f"The dependency-based estimate finishes on {finish.isoformat()}, after the target date {target_date.isoformat()}. Review estimates or target date."
    return {
        "requirements_text": payload.requirements_text,
        "target_date": payload.target_date,
        "tasks": scheduled,
        "estimated_finish": finish.isoformat(),
        "warning": warning,
        "schedule_assumption": "Effort is estimated at 8 hours per working day. Independent tasks share the project start date; dependencies begin after predecessor completion. No team capacity or holidays are included.",
    }


@app.post("/projects/{project_id}/requirements/approve", status_code=201)
def approve_decomposition(
    project_id: str,
    payload: ApproveDecompositionIn,
    user: Annotated[User, Depends(auth_user)],
    db: Db,
):
    require_pm(db, project_id, user)
    date.fromisoformat(payload.target_date)
    ordered = ordered_draft(payload.tasks)
    task_ids = {task.key: uid() for task in ordered}
    due_by_key: dict[str, date] = {}
    for task in ordered:
        due = date.fromisoformat(task.due_date)
        for dependency in task.dependencies:
            if due < due_by_key[dependency]:
                raise HTTPException(status_code=422, detail="A task due date cannot be earlier than its dependency.")
        due_by_key[task.key] = due
    requirement = RequirementRecord(
        project_id=project_id,
        text=payload.requirements_text,
        target_date=payload.target_date,
        created_by=user.id,
    )
    db.add(requirement)
    db.flush()
    for position, task in enumerate(ordered, 1):
        task_row = Task(
            id=task_ids[task.key],
            project_id=project_id,
            title=task.title.strip(),
            description=task.description.strip(),
            status="TODO",
            priority="MEDIUM",
            due_date=task.due_date,
            assignee_id=None,
            required_skills=list(dict.fromkeys(skill.strip() for skill in task.required_skills if skill.strip())),
            effort_hours=task.effort_hours,
            dependencies=[task_ids[key] for key in task.dependencies],
            sort_order=position,
            requirement_id=requirement.id,
        )
        db.add(task_row)
        record_task_event(db, task_row, "TASK_CREATED", user, "Task created from an approved requirements draft.", {"source": "requirements"})
    db.commit()
    return {"requirement_id": requirement.id, "task_ids": list(task_ids.values()), "count": len(task_ids), "message": "Approved tasks were added to Work without assignees."}


@app.post("/projects/{project_id}/tasks", response_model=TaskOut, status_code=201)
def add_task(project_id: str, payload: TaskCreate, user: Annotated[User, Depends(auth_user)], db: Db):
    require_pm(db, project_id, user)
    if payload.assignee_id:
        assignee = db.get(User, payload.assignee_id)
        if not assignee:
            raise HTTPException(status_code=422, detail="The selected assignee does not exist.")
        membership(db, project_id, assignee)
    task = Task(project_id=project_id, title=payload.title, description=payload.description, status=payload.status, priority=payload.priority, due_date=payload.due_date, assignee_id=payload.assignee_id, required_skills=payload.required_skills, effort_hours=payload.effort_hours, dependencies=payload.dependencies, sort_order=payload.sort_order)
    db.add(task)
    db.flush()
    record_task_event(db, task, "TASK_CREATED", user, "Task created manually.", {"source": "manual"})
    if task.assignee_id:
        assignee = db.get(User, task.assignee_id)
        record_task_event(db, task, "TASK_ASSIGNED", user, f"Task assigned to {assignee.full_name if assignee else 'a team member'}.", {"assignee_id": task.assignee_id})
    db.commit()
    db.refresh(task)
    return task


@app.patch("/tasks/{task_id}/status")
def update_task_status(task_id: str, new_status: str, user: Annotated[User, Depends(auth_user)], db: Db):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")
    m = membership(db, task.project_id, user)
    if m.role != "PM" and task.assignee_id != user.id:
        raise HTTPException(status_code=403, detail="You can only update tasks assigned to you.")
    if new_status not in {"TODO", "IN_PROGRESS", "DONE", "BLOCKED"}:
        raise HTTPException(status_code=422, detail="Choose a valid task status.")
    old_status = task.status
    if old_status != new_status:
        task.status = new_status
        record_task_event(db, task, "STATUS_CHANGED", user, f"Status changed from {old_status} to {new_status}.", {"old_status": old_status, "new_status": new_status})
        db.commit()
    return {"id": task.id, "status": task.status}


@app.patch("/tasks/{task_id}", response_model=TaskOut)
def edit_task(task_id: str, payload: TaskUpdate, user: Annotated[User, Depends(auth_user)], db: Db):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")
    require_pm(db, task.project_id, user)
    changes = payload.model_dump(exclude_unset=True)
    previous_title = task.title
    previous_due_date = task.due_date
    previous_assignee_id = task.assignee_id
    if "title" in changes:
        task.title = changes["title"].strip()
    if "due_date" in changes:
        task.due_date = changes["due_date"]
    if "effort_hours" in changes:
        task.effort_hours = changes["effort_hours"]
    if "assignee_id" in changes:
        assignee_id = changes["assignee_id"]
        if assignee_id is not None:
            assignee = db.get(User, assignee_id)
            if not assignee:
                raise HTTPException(status_code=422, detail="The selected assignee does not exist.")
            assigned_membership = membership(db, task.project_id, assignee)
            if assigned_membership.role != "TEAM_MEMBER":
                raise HTTPException(status_code=422, detail="Tasks can only be assigned to project team members.")
        task.assignee_id = assignee_id
    if task.title != previous_title:
        record_task_event(db, task, "TASK_UPDATED", user, "Task title updated.", {"field": "title", "old_value": previous_title, "new_value": task.title})
    if task.due_date != previous_due_date:
        record_task_event(db, task, "TASK_UPDATED", user, "Task due date updated.", {"field": "due_date", "old_value": previous_due_date, "new_value": task.due_date})
    if task.assignee_id != previous_assignee_id:
        assigned_user = db.get(User, task.assignee_id) if task.assignee_id else None
        summary = f"Task assigned to {assigned_user.full_name}." if assigned_user else "Task set to unassigned."
        record_task_event(db, task, "TASK_ASSIGNED", user, summary, {"old_assignee_id": previous_assignee_id, "new_assignee_id": task.assignee_id})
    db.commit()
    db.refresh(task)
    return task


@app.delete("/tasks/{task_id}", status_code=204)
def delete_task(task_id: str, user: Annotated[User, Depends(auth_user)], db: Db):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")
    require_pm(db, task.project_id, user)
    record_task_event(db, task, "TASK_DELETED", user, "Task deleted.")
    db.delete(task)
    db.commit()
