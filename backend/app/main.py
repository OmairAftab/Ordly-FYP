from __future__ import annotations

import hashlib
import secrets
import smtplib
import ssl
import uuid
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from typing import Annotated

import jwt
from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, EmailStr, Field, StrictInt
from pydantic_settings import BaseSettings, SettingsConfigDict
from pwdlib import PasswordHash
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, JSON, String, create_engine, select
from sqlalchemy.orm import DeclarativeBase, Mapped, Session, mapped_column, sessionmaker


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


class TaskCreate(BaseModel):
    title: str = Field(min_length=1, max_length=240)
    description: str = Field(default="", max_length=4000)
    status: str = Field(default="TODO", pattern=r"^(TODO|IN_PROGRESS|DONE|BLOCKED)$")
    priority: str = Field(default="MEDIUM", pattern=r"^(LOW|MEDIUM|HIGH|URGENT)$")
    due_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    assignee_id: str | None = None
    required_skills: list[str] = Field(default_factory=list, max_length=80)


class TaskUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=240)
    assignee_id: str | None = None
    due_date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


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


def invitation_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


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


@app.get("/projects/{project_id}/tasks", response_model=list[TaskOut])
def list_tasks(project_id: str, user: Annotated[User, Depends(auth_user)], db: Db):
    m = membership(db, project_id, user)
    query = select(Task).where(Task.project_id == project_id)
    if m.role != "PM":
        query = query.where(Task.assignee_id == user.id)
    return db.scalars(query.order_by(Task.due_date, Task.title)).all()


@app.post("/projects/{project_id}/tasks", response_model=TaskOut, status_code=201)
def add_task(project_id: str, payload: TaskCreate, user: Annotated[User, Depends(auth_user)], db: Db):
    require_pm(db, project_id, user)
    if payload.assignee_id:
        assignee = db.get(User, payload.assignee_id)
        if not assignee:
            raise HTTPException(status_code=422, detail="The selected assignee does not exist.")
        membership(db, project_id, assignee)
    task = Task(project_id=project_id, title=payload.title, description=payload.description, status=payload.status, priority=payload.priority, due_date=payload.due_date, assignee_id=payload.assignee_id, required_skills=payload.required_skills)
    db.add(task)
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
    task.status = new_status
    db.commit()
    return {"id": task.id, "status": task.status}


@app.patch("/tasks/{task_id}", response_model=TaskOut)
def edit_task(task_id: str, payload: TaskUpdate, user: Annotated[User, Depends(auth_user)], db: Db):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")
    require_pm(db, task.project_id, user)
    changes = payload.model_dump(exclude_unset=True)
    if "title" in changes:
        task.title = changes["title"].strip()
    if "due_date" in changes:
        task.due_date = changes["due_date"]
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
    db.commit()
    db.refresh(task)
    return task


@app.delete("/tasks/{task_id}", status_code=204)
def delete_task(task_id: str, user: Annotated[User, Depends(auth_user)], db: Db):
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found.")
    require_pm(db, task.project_id, user)
    db.delete(task)
    db.commit()
