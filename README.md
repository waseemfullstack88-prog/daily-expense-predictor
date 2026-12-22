# Daily Expense Predictor

A full-stack expense tracker with a Python-powered next-day/week/month
spend forecast. HTML/CSS/JS frontend, PHP + MySQL backend, Python
prediction engine, JSON as the wire format between all three.

## Stack

| Layer        | Tech                                             |
|--------------|---------------------------------------------------|
| Frontend     | HTML5, CSS3, vanilla JS (fetch + JSON)            |
| Backend API  | PHP 8 (PDO/MySQL, session-based auth)             |
| Database     | MySQL / MariaDB                                   |
| Prediction   | Python 3 (standard library only — no dependencies)|

## Folder structure

```
expense_predictor/
├── auth/               login.php, signup.php, logout.php, me.php
├── api/                add_expense.php, get_expenses.php, predict.php,
│                        budget.php, ai_advice.php
├── config/              db.php, helpers.php
├── python/              predict.py   (called via shell_exec from predict.php)
├── assets/css/          style.css
├── assets/js/           auth.js, dashboard.js
├── sql/                 schema.sql
├── login.html
├── signup.html
└── dashboard.html
```

## Setup

1. **Create the database**
   ```bash
   mysql -u root -p < sql/schema.sql
   ```

2. **Configure DB credentials** in `config/db.php` (host/user/password).
   Also confirm `PYTHON_BIN` points to a valid `python3` on your server.

3. **Serve the project** with PHP's built-in server (or Apache/Nginx):
   ```bash
   php -S localhost:8000
   ```
   Then open `http://localhost:8000/signup.html`.

4. Make sure the web server user can execute `python3` and read
   `python/predict.py` (the PHP endpoint shells out to it).

## AI Advice

The dashboard's **🤖 AI Advice** panel is powered entirely by the local
Python prediction model — no external AI service or API key needed.
`api/ai_advice.php` runs `python/predict.py` on the user's last 90 days
of expenses and turns the forecast (tomorrow / 7-day / 30-day spend,
trend direction, category breakdown) into personalized saving tips,
combined with budget-aware rule-based advice. If the Python engine
can't run, the endpoint falls back to rule-based tips alone.

## Monthly budget

The budget is stored in the `users.monthly_budget` column via
`api/budget.php` (GET/POST), so it follows the account across browsers
and devices. Budgets saved by the old localStorage-based version are
migrated to the database automatically on the next dashboard load.

## How prediction works

`api/predict.php` pulls up to 365 days of a logged-in user's expenses
from MySQL, writes them to a temp JSON file, and invokes
`python/predict.py`. The script:

1. Aggregates spend per calendar day (missing days count as $0).
2. Fits an ordinary-least-squares trend line over daily totals
   (falls back to a simple moving average if history is under 7 days).
3. Returns tomorrow's predicted spend, plus 7-day and 30-day rolling
   forecasts, trend direction, and top spending categories — all as JSON.

The headline prediction is cached in the `predictions` table for history.

## Auth model

Sessions are PHP native sessions (`$_SESSION`), set on login/signup and
checked via `require_login()` in `config/helpers.php`. Passwords are
hashed with `password_hash()` (bcrypt) — never stored in plain text.
Frontend calls always use `credentials: "include"` so the session
cookie is sent with every fetch.

## Notes / next steps

- Add CSRF tokens if deploying beyond local/dev use.
- Add rate limiting on `auth/login.php` to blunt brute-force attempts.
- Swap the OLS trend model in `predict.py` for a seasonal model
  (e.g. day-of-week effects) once you have a few months of real data.
