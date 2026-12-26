# BriefReady

**No quote, no "Confirmed".** BriefReady turns a vague client request into an editable brief. Every confirmed
point is backed by the client's own words, and every open decision becomes a question.

Team UNCODED: Ganti Medha Ramani, Rayapati Likith

## Run it

You need Python 3.11+ and Node 22+.

Back end (terminal 1):

```bash
cd backend
python -m venv .venv
source .venv/bin/activate        # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env             # Windows: copy .env.example .env
uvicorn main:app --port 8000
```

Front end (terminal 2):

```bash
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. No API key is needed: without `GROQ_API_KEY` the app uses its rule engine and says so.

## Settings

| Variable | Where | Purpose |
|---|---|---|
| `GROQ_API_KEY` | back end | Enables AI extraction |
| `ALLOWED_ORIGINS` | back end | Comma-separated front-end URLs allowed to call the API |
| `RATE_LIMIT_PER_MINUTE` | back end | Analyze and merge requests per client, default 30 |
| `VITE_API_URL` | front end, at build time | Address of the deployed API |

## How it works

| Part | What it does |
|---|---|
| `backend/rules.py` | Rule-based extraction, 10-decision checklist, Question Ladder |
| `backend/proof_lock.py` | Checks each quote against the text on whole words and returns highlight positions |
| `backend/merge.py` | Tags reply points New, Resolved, Changed, Conflict or Unchanged |
| `backend/answers.py` | Reads answers from the client answer link |
| `backend/main.py` | API: `/api/analyze`, `/api/merge`, `/api/recompute`, `/health` |
| `frontend/src` | React, TypeScript, Vite, Tailwind |

The AI proposes points; ordinary code decides whether a quote exists. A matching quote shows the words are there,
not that they were understood correctly, so every point stays editable.

## Client answer link

On the Question Ladder, **Copy client link** puts the top five questions inside the link itself (after `#`, so
they are not sent to the web server). The client needs no account. They send their answers back as text, and
Reply Merge ties each answer to its question. The link only works for others once the app is deployed.

## Privacy

- Emails, phone numbers and card-like numbers are masked in the browser before anything is sent.
- The server does not save request text.
- To survive a refresh, the masked message, brief and reply are kept in the browser tab (`sessionStorage`).
  Closing the tab clears them.

## Test

```bash
cd backend && pip install -r requirements-dev.txt && pytest -q tests
cd frontend && npm run build && npm run lint
```

Browser test of the main journeys (start the back end without an API key, then `npm run preview -- --port 5173`):

```bash
pip install playwright && playwright install chromium
python e2e/browser_test.py
```

## Known limits

- English only.
- The rule engine recognises common wording. Unusual phrasing may be missed, so AI mode reads more.
- A negated or ambiguous sentence can still be misread; review each quote.
- The rate limit is held in memory and resets when the server restarts.
