# Kanova Estimator

A mobile app that turns photos of a cleaning job into a priced quote.

A cleaning or maintenance business photographs the surfaces to be cleaned (windows, floors, walls,
benchtops and so on). The app identifies each surface, estimates its area and how dirty it is,
and produces a quote. Every estimate comes with a low–high range, because a photo can't be
measured exactly. After the job, the business records the real measurements and hours, and the
app shows how accurate its estimates were.

## Features

- **Photo-to-quote estimation:** photos are analysed by a vision AI model (Anthropic Claude),
  which returns surface type, area (m²), soiling level and confidence in a fixed JSON format.
- **Text or voice job descriptions:** describe the job by typing or speaking (on-device
  speech-to-text), with or without photos.
- **Reference-object scaling:** an A4 sheet or a card placed in the photo improves size estimates.
- **Pricing engine:** converts area into labour hours using productivity rates per surface type,
  then adds consumables, travel, margin, a minimum charge and GST. Every rate can be edited per business.
- **Editable quotes:** the user can correct the AI's estimate before saving. The original AI
  estimate is kept next to the corrected values.
- **Accuracy tracking:** compares AI estimates with on-site measurements, and quoted hours with
  actual hours.
- **Customers, quotes and invoices:** customer records, per-business quote numbers, invoices
  created from quotes, and PDF export of quotes.
- **Multi-business accounts:** each business's data is isolated using database row-level security.
- **Free trial and plans:** quote and estimate limits, including a daily estimate cap, enforced
  on the server.
- **Account deletion** from within the app.

## How it works

```
Phone app ──photos──▶ Supabase Edge Function ──▶ Claude vision model
    ▲                    (checks login & limits)        │
    │                                                   ▼
    └──── quote ◀── Pricing engine ◀── surfaces (type, area range, soiling)
```

1. The app resizes the photos and sends them to the `estimate` server function.
2. The function checks the user's login and plan limits, then sends the photos and the
   business's surface list to the AI model. The AI API key stays on the server and never ships in the app.
3. The AI returns structured JSON, which is validated and saved for accuracy measurement.
4. The pricing engine, which uses no AI, calculates hours and price from the business's rate card.

## Tech stack

| Part | Technology |
|---|---|
| Mobile app | Expo (React Native + TypeScript), Expo Router. Runs on Android, iOS and web |
| Backend | Supabase: PostgreSQL, authentication, row-level security, Edge Functions (Deno) |
| AI | Anthropic Claude vision, with structured JSON output |
| Pricing | Pure TypeScript package with unit tests |

## Project structure

```
kanova-estimator/
├── apps/mobile/          Expo app (screens in src/app/, shared code in src/lib/ and src/components/)
├── packages/pricing/     Quote engine: pure TypeScript, no I/O, unit-tested
├── packages/vision/      Photos → AI → structured surface estimates (prompt, schema, CLI)
├── packages/server/      Local development server for testing the AI estimate (port 8787)
├── supabase/migrations/  Database tables, security policies and functions
├── supabase/functions/   Server functions: estimate, delete-account
└── scripts/              Copies shared package code into the server functions
```

The `pricing` and `vision` packages are written to run unchanged in Node, Deno and React Native.

## Setup

### Requirements
- Node.js and npm
- A Supabase project
- An Anthropic API key
- Expo Go on an Android phone, for testing

### 1. Install dependencies
```bash
npm install
```

### 2. Environment variables
- Copy `.env.example` to `.env` in the project root and add `ANTHROPIC_API_KEY`.
  This is only needed for the CLI and the local server.
- Copy `apps/mobile/.env.example` to `apps/mobile/.env` and add your Supabase URL and publishable key.

### 3. Database and server functions
```bash
npm run db:push                                    # apply database migrations
npx supabase secrets set ANTHROPIC_API_KEY=...     # give the server function its AI key
npm run functions:deploy                           # deploy the estimate and delete-account functions
```

### 4. Run the app
```bash
npm run app
```
Scan the QR code with Expo Go. Use `npm run app:tunnel` if the phone is on a different network.

## Useful commands

| Command | What it does |
|---|---|
| `npm test` | Run all unit tests |
| `npm run typecheck` | Type-check all packages |
| `npm test -w @kanova/pricing` | Test the pricing engine only |
| `npm run estimate -- photo.jpg` | Estimate a photo from the command line |
| `npm run server` | Start the local estimate server |

## Pricing rules

- Labour hours = area ÷ productivity rate (m²/hour for that surface) × multipliers (such as soiling).
- Price = cost ÷ (1 − margin). Margin is true margin, not markup.
- Calculations keep full precision, and money is rounded to cents only in the final quote.
- A minimum charge and GST are applied to the final price.

## Security

- Each business's data is protected by row-level security in the database.
- Clients can update only specific columns; everything else is changed through server functions.
- New businesses are created only through a database function (`create_business`).
- The AI API key is stored as a server secret and never included in the app.
- Login sessions are stored in the phone's secure storage.

## Future work

- AR measurement (ARKit / ARCore, LiDAR) for more accurate areas
- Automatic rate calibration from each business's actual job times
