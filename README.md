# Pocket Ledger

A small income and expense tracker built with React, Tailwind CSS, FastAPI, and PostgreSQL.

## Features

- Record income and expenses with a date, category, amount, and optional description.
- View, search, and filter transaction history.
- Choose a month to see its income, expenses, balance (income minus expenses), and transaction history.
- Manage bank, cash, and other accounts with starting balances and account-specific transactions.
- Delete a transaction.

## Database choice

PostgreSQL is a good fit because money entries have a consistent structure and the app needs reliable totals. It also works directly with Render. Render's free PostgreSQL database currently has 1 GB of storage and expires 30 days after creation; it has a 14-day grace period to upgrade before deletion. Treat it as a prototype database and export or upgrade before expiry if you need to keep the records. A database hosted outside Render is another option if you need a longer-running free prototype.

The API uses PostgreSQL when `DATABASE_URL` is set. Without it, it falls back to a local SQLite file for development. The SQLite file is local to the backend and is not persistent on Render's free web service.

## Run locally

### Backend

From `backend`, install the dependencies and run:

```sh
pip install -r requirements.txt
uvicorn main:app --reload
```

The API runs at `http://localhost:8000`; interactive API docs are at `/docs`. For local PostgreSQL, set `DATABASE_URL` to its connection URL before starting the API. The default development database is `backend/expenses.db`.

### Frontend

From `frontend`, install the dependencies already listed in `package.json`, then run:

```sh
npm run dev
```

The frontend uses `http://localhost:8000` by default. To use a different API origin, create `frontend/.env.local` with:

```env
VITE_API_URL=http://localhost:8000
```

## Deploy on Render

1. Create a Render PostgreSQL database and copy its **Internal Database URL**.
2. Create a Python web service for the `backend` directory. Use `pip install -r requirements.txt` as the build command and `uvicorn main:app --host 0.0.0.0 --port $PORT` as the start command.
3. Add `DATABASE_URL` using the database URL and `CORS_ORIGINS` using the deployed frontend origin (for example, `https://your-site.onrender.com`) to the backend environment.
4. Create a Render static site for `frontend`. Use `npm install && npm run build` as the build command and `dist` as the publish directory.
5. Add `VITE_API_URL` to the static site environment, set to the deployed backend URL (for example, `https://your-api.onrender.com`). Redeploy the frontend after adding it.

The API creates its initial table when it starts. For a public production app, add authentication before storing personal financial records.

## Accounts and balances

The app creates Bank and Cash accounts with zero starting balances. Edit each account to enter the balance you already have (for example, Bank ₹5,000 and Cash ₹2,000). When adding income or an expense, select the account it belongs to. The account's current balance is its starting balance plus its recorded income minus its recorded expenses. The monthly summary only includes transactions dated in the selected month; account balances include all recorded transactions.

Accounts with transactions cannot be removed until those transactions are deleted. If upgrading an existing database from the first app version, its previous entries are kept and assigned to Bank.
