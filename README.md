# Mahayagam 2.0 booking service

Takes pass bookings from the website, collects payment through Razorpay, sends
the pass on WhatsApp through MSG91, checks people in at the gate, and keeps
sponsor enquiries. Built on `node-server-engine`, with Postgres.

## Run it

```bash
npm install
cp .env.example .env     # then add the Razorpay test keys
npm run keys             # once: the key that signs staff sign-ins
npm run db               # a Postgres on port 5433; leave it running
npm run dev              # http://localhost:8080, API docs at /docs
```

The first staff account (`admin` for the office, `gate` for scanning):

```bash
STAFF_PASSWORD='at least 10 characters' npm run create-staff -- office@example.org admin "Event office"
```

In PowerShell: `$env:STAFF_PASSWORD='...'; npm run create-staff -- office@example.org admin "Event office"`

| Command                              | What it does                                       |
| ------------------------------------ | -------------------------------------------------- |
| `npm test`                           | Unit tests, then API tests on a throwaway Postgres |
| `npm run typecheck` · `npm run lint` | Checks                                             |
| `npm run build` · `npm start`        | Compile to `dist/`, run it                         |

Tests never reach Razorpay or MSG91: stand-ins run on this computer.

## How a booking works

1. The website sends the pass, the number of people, a name and a WhatsApp number
   to `POST /public/bookings`. The price comes from `src/catalogue/passes.json`,
   never from the browser.
2. The service saves the booking as `pending` and opens a Razorpay order.
3. The visitor pays in Razorpay Checkout.
4. Three things can report the payment: the browser, Razorpay's webhook, and a
   check that runs every minute. Each one only makes the service ask Razorpay
   about the order. The booking is confirmed once, for the exact amount.
5. The pass goes out on WhatsApp, and the website shows it. Its QR code opens
   `https://<website>/?pass=<reference>`.

A cancelled booking is never revived. If money arrives for one, the audit row is
`PAID_AFTER_CANCELLATION`: refund it in the Razorpay dashboard.

## Tables

| Table              | Holds                                                |
| ------------------ | ---------------------------------------------------- |
| `Bookings`         | Who booked which pass, for how many, and who came in |
| `Payments`         | The Razorpay order of each booking                   |
| `WhatsAppMessages` | Every attempt to send a pass                         |
| `SponsorEnquiries` | Brands that asked for the sponsor details            |
| `Nominations`      | Creators put forward for the awards                  |
| `Users`            | Staff accounts                                       |
| `Audits`           | Who changed what                                     |

Migrations are in `src/db/migrations` and run when the service starts
(`RUN_DB_MIGRATION=true`). The engine records them in `SequelizeMeta`.

## Go live

- **Razorpay:** set the live keys. In the dashboard turn on automatic capture,
  and add a webhook for `order.paid` to
  `https://<this service>/public/payments/razorpay/webhook`. It needs no secret
  here, because its content is never trusted.
- **WhatsApp:** [docs/WHATSAPP.md](docs/WHATSAPP.md).
- **Settings:** `NODE_ENV=production`, `DATABASE_URL`, `PRIVATE_KEY`, `SITE_URL`,
  `CORS_ORIGIN`, `PUBLIC_SERVICE_URL`, `TRUST_PROXY`. The service refuses to start
  when a setting is unsafe, and says which.
- **Prices:** change `src/catalogue/passes.json` here and
  `src/data/passes.json` in the website together. A test fails when they differ.
- `docker build -t mahayagam-booking .` makes an image that runs as a normal user.

## Structure

```
src/
  index.ts         start-up
  app/             server, security headers, rate limits, staff access, settings check
  catalogue/       passes, prices, event facts
  db/              models, migrations, connection
  payments/        the Razorpay client
  notifications/   the WhatsApp message, the pass picture, sponsor email
  actions/         booking, payment, sending and the every-minute check
  endpoints/       auth, booking, checkIn, nomination, sponsor: routes, validators, handlers, docs
test/              API tests over HTTP
```
