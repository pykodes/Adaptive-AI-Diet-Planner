# NutriAdapt

Adaptive AI Diet Planner with a Flask backend, static frontend, and SQLite database.

## Project layout

```text
backend/       Flask application
database/      SQLite schema and database
frontend/      HTML, CSS, JavaScript, and image assets
requirements.txt
app.py         Compatibility launcher
.venv/         Local Python virtual environment (not checked in)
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

For existing Node.js users, `npm run start:node` continues to run the alternate
Node server in `main.js`.
