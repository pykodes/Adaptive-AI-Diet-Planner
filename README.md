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
node --test tests/frontend_data.test.js
```

Authentication uses a server-managed, HTTP-only session cookie; patient records
are loaded from SQLite after login rather than trusted from browser storage.
Passwords are stored as salted scrypt hashes. Patient profile, preferences,
meal plans, daily hydration logs, grocery items, and login sessions are stored
in their respective related tables in `database\nutriadapt.sqlite`.
Account signup stores the name, age, phone number, and email, plus a password
hash for password-based sign-in. Email addresses are unique regardless of case;
phone numbers are not unique.
Dietary and pace preferences are collected later in the planner, not during
account creation.
Diet types and health conditions support multiple selections and are saved with
the patient profile.
Meal plans and grocery lists use Indian regional templates based on a saved
Indian state or Union Territory. The planner supports vegetarian, eggetarian,
non-vegetarian, and vegan preferences; regional staples are grouped into
Indian grocery categories. Existing patient databases gain the state field on
startup, with older broad cuisine preferences used to choose a migration
default.
Regional meal nutrition is estimated per listed serving; generated portion
sizes are scaled to the selected daily calorie target and shown in the planner.
Saved plans with outdated daily totals are realigned to the current target when
the session is restored.
Profile photos are limited to 5 MB, normalized to JPEG at up to 512 pixels, and
stored with the patient record.
Regional meal selection now scores complete meal combinations against the
protein, carbohydrate, fat, and fiber targets, then scales each meal as a whole
to preserve its estimated nutrient ratios. The planner displays the generated
daily estimate beside the target and reports any remaining gap. Fiber values are
currently a fixed 7 g per listed meal before portion scaling, not measured
ingredient-level nutrition.

Use the Flask/Python server above for authenticated access. Opening `frontend\index.html`
directly or serving the static folder without the API does not provide sign-in.

## Google sign-in

Google sign-in is optional. Configure a Google OAuth client ID for a Web application,
add the app's origin to its authorized JavaScript origins, and set `GOOGLE_CLIENT_ID`
in the server environment before starting the app. For local development:

```powershell
$env:GOOGLE_CLIENT_ID = 'your-client-id.apps.googleusercontent.com'
python app.py
```

The client ID is public and is used by Google's Identity Services; the server verifies
each returned ID token before creating or signing into a SQLite account. Verified
email addresses are used to link an existing account. Google standard sign-in shares
name, email, and profile photo, but does not provide date of birth or gender; enter
those details in the profile if needed. Never put a Google client secret in frontend
code or commit credentials.

## Blood report OCR

The Diet Planner includes the blood report upload, review, and saved-report history
flow. A saved report is required before generating a diet plan; profile edits remain
available without uploading another report. It accepts PDF, DOCX, TXT, and common
image formats up to 15 MB. PDF text and DOCX/TXT content are read locally; scanned
PDFs and images require the local Tesseract OCR executable. Install Tesseract for
Windows. The app detects the default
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

## Unified diet assessment and biomarker safety

Before a new plan is generated through the web planner, the backend combines the
saved age, sex, height, weight, activity factor, and pace with the two most recent
blood reports. The shared assessment ruleset (`0.1.0`) uses only flags and
reference intervals supplied by those reports; it does not convert units or
diagnose conditions. Missing, ambiguous, or conflicting results remain unknown.
Assessment snapshots and their ruleset version are recorded in
`diet_assessments`.

Risk-direction laboratory flags (high creatinine, low eGFR, high BUN/urea, or any
flagged sodium or potassium result) pause routine diet generation for qualified
clinical review. Older-adult profiles also require a specialized assessment. Other
out-of-range results are shown as provisional, review-only considerations; they
are not treated as nutrient prescriptions or meal restrictions. The current food
catalog does not have validated mineral or micronutrient composition, so the
planner does not claim to optimize those nutrients. The assessment is not a
substitute for clinical care, and every extracted value should be checked against
the original report.
The planner also pauses automatic calorie calculation for the “Other” sex
category rather than silently substituting a male or female equation.
The browser uses the regional JavaScript meal generator after this backend
assessment. The separate `/api/patients/<id>/rule-plan` endpoint remains a
legacy Python food optimizer with stricter profile validation and is not called
by the browser planner; its meal output should not be treated as identical.
