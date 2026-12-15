# NutriAdapt

Adaptive AI Diet Planner with a Flask backend, static frontend, and SQLite database.

## Project layout

```text
backend/       Flask API and server
database/      SQLite schema and database
frontend/      HTML, CSS, JavaScript, and image assets
services/      Reusable OCR and report-processing logic
tests/         Backend and service tests
app.py         Application launcher
requirements.txt
```

## Run locally

The project expects Python 3.10 or newer. From the project root, create and activate
the virtual environment, then install the application dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python app.py
```

The server listens on `http://127.0.0.1:3000` by default. Set `HOST` or `PORT` to
override the address, or pass `--port 5000 --no-open` when launching the app.
The application creates or updates `database\nutriadapt.sqlite` on startup.

Run the automated tests from the project root:

```powershell
python -m unittest discover -s tests
```

Authentication uses a server-managed, HTTP-only session cookie; patient records
are loaded from SQLite after login rather than trusted from browser storage.
Passwords are stored as salted scrypt hashes. Patient profile, preferences,
meal plans, daily hydration logs, grocery items, and login sessions are stored
in their respective related tables in `database\nutriadapt.sqlite`.

Use the Flask/Python server above for authenticated access. Opening `frontend\index.html`
directly or serving the static folder without the API does not provide sign-in.

## Blood report OCR

The authenticated workspace includes a Blood Reports page. It accepts PDF, DOCX,
TXT, and common image formats up to 15 MB. PDF text and DOCX/TXT content are read
locally; scanned PDFs and images require the local Tesseract OCR executable. Install
Tesseract for Windows. The app detects the default
`C:\Program Files\Tesseract-OCR\tesseract.exe` location; for a custom install, set
its executable path before starting the server:

```powershell
$env:TESSERACT_CMD = 'C:\Program Files\Tesseract-OCR\tesseract.exe'
python app.py
```

Install the Python OCR/document dependencies with:

```powershell
python -m pip install -r requirements.txt
```

Uploaded file bytes are processed in memory and are not retained.
After reviewing and saving the extraction, the report text and entered results are
stored in the `blood_reports` and `blood_report_components` SQLite tables. OCR can
misread medical values; verify every result against the original report.
