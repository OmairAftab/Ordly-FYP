# Ordly API (local development)

## 1. Install PostgreSQL on Windows

Download the interactive Windows installer from [postgresql.org](https://www.postgresql.org/download/windows/). Install PostgreSQL 18 64-bit and select PostgreSQL Server, pgAdmin 4, and Command Line Tools. Keep port `5432`. During setup, choose and save a password for the `postgres` administrator account. Stack Builder is optional.

Open pgAdmin 4, connect to the local server, and create:

- Login/Group Role: `ordly_app`, with a new local password and `Can login` enabled.
- Database: `ordly`, with owner `ordly_app`.

In pgAdmin, create the role first, then create the database. Do not use the `postgres` administrator password as the app password.

## 2. Configure and start the API (PowerShell)

From the repository root:

```powershell
Copy-Item backend/.env.example backend/.env
notepad backend/.env
```

Set `DATABASE_URL` to use the `ordly_app` password you just chose. If it contains URL-reserved characters, percent-encode them in the URL. Generate a private JWT key with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

Copy that output into `JWT_SECRET`. For SMTP, use your rotated Brevo SMTP password in `SMTP_PASS`; the pasted credential should be revoked. `SMTP_FROM_EMAIL` is set to the address you provided; Brevo must verify it as a sender before it can send mail. Keep `backend/.env` private and out of source control.

For the Requirements page's task breakdown, add your Google AI Studio key to `GEMINI_API_KEY` in `backend/.env`. Keep the key private. `GEMINI_MODEL` can remain at its example value unless you choose another model supported by your account. The Requirements page asks the PM to consent before sending requirement text to Gemini; generated tasks remain drafts until the PM approves them.

The Requirements page also accepts `.docx` and text-based `.pdf` files up to 10 MB for text extraction. The API does not retain uploaded documents. Scanned PDFs require OCR before upload. Install the added upload and document parsing packages with `python -m pip install -r requirements.txt`.

Then run:

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Check `http://127.0.0.1:8000/health`; interactive API documentation is at `http://127.0.0.1:8000/docs`.

## 3. Start the frontend

In a second PowerShell window, from the repository root:

```powershell
npm ci
npm run dev
```

The invite link uses `http://127.0.0.1:5174`. This works when the invitee opens it on the same computer running the app. A person opening the email on a different device cannot use that local address; remote invitations need a reachable development URL or deployment.

The first PM account and initial project are created at `http://127.0.0.1:5174/secure`. Invitations open at `/invite/accept`. The old preview remains at `/` and continues to use browser-local sample data.

The API creates tables on first startup and applies additive task-column updates when it starts. For a lasting or shared deployment, use managed schema migrations, HTTPS, production secrets and a public frontend URL before using real project data.
