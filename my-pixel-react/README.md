# Heaven Hotel

A React/Vite restaurant ordering app connected to the Django REST API in `../backed`.

## Run locally

Start the backend first:

```sh
cd ../backed
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

The first Django superuser is the manager account. Sign in with that account, add menu dishes, and create manager or kitchen accounts from the manager dashboard. Public registration creates customer accounts.

Then start the frontend:

```sh
cd ../my-pixel-react
npm install
npm run dev
```

The frontend uses `http://127.0.0.1:8000/api` by default. Override it with `VITE_API_BASE_URL` when the API is hosted elsewhere, for example:

```text
VITE_API_BASE_URL=https://example.com/api
```

## Connected flows

- JWT registration, login, token refresh, and profile updates.
- Email-based password reset. In local development, reset emails are printed in the Django terminal; configure SMTP environment variables for real email delivery.
- Public menu browsing with database-backed categories, manager menu updates, availability controls, and image uploads saved under the backend media directory.
- Customer order placement/history, cancellation while received, and post-service dish ratings.
- Kitchen order polling and staff-only status updates.
- Profile roles for customers, kitchen staff, and managers; order prep timestamps and totals; manager staff controls and CSV export.
- Payment records include phone, amount, receipt, status, and M-Pesa checkout request ID; the current demo creates pending records only.

## API routes and M-Pesa setup

The API also exposes aliases `POST /api/register/` and `POST /api/login/`, role-limited `POST /api/menu/<id>/toggle/`, `GET /api/stats/`, and `GET /api/reports/sales.csv`. Existing `/api/auth/register/` and `/api/auth/token/` routes remain supported.

The `POST /api/payments/mpesa/` route starts a Daraja STK push. Configure these environment variables on the backend; do not commit their values:

- `MPESA_ENVIRONMENT` (`sandbox` or `production`)
- `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`
- `MPESA_SHORTCODE`, `MPESA_PASSKEY`
- `MPESA_CALLBACK_URL` (public HTTPS URL ending in `/api/payments/callback/`)
- `MPESA_CALLBACK_TOKEN` (a long random secret)

The callback URL includes this token as a query parameter because Daraja callbacks do not use the app's JWT. The callback validates it and matches the checkout request ID and amount before marking an order paid. Configure HTTPS and redact callback query strings from access logs. Until valid Daraja credentials and a reachable callback URL are configured, payment initiation returns a configuration error and does not create an awaiting-payment order.

Waiter calls are still a local demo action.
