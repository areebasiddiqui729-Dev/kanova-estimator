# Kanova Estimator

A mobile app that turns photos of a cleaning job into a priced quote. An AI vision model
(Anthropic Claude) identifies each surface and estimates its area and soiling level, and a
pricing engine turns that into a quote.

## Option 1: Install the app (easiest)

Install `Kanova-Estimator-1.0.2.apk` (in the submission folder) on an Android phone,
then sign up and create a quote. The backend is already online, so nothing else is needed.

## Option 2: Run from source code

**Requirements:** Node.js 20 or newer, and the **Expo Go** app on an Android phone.

```bash
cd kanova-estimator
npm install
npm run app
```

Scan the QR code shown in the terminal with Expo Go. The phone and computer must be on the
same Wi-Fi. If they are not, use `npm run app:tunnel` instead.

To open it in a web browser instead of a phone, run `npm run web`.

The file `apps/mobile/.env` is already filled in and connects the app to the live server.

## Run the tests

```bash
npm test
```

## Project structure

```
apps/mobile/          The mobile app (Expo, React Native, TypeScript)
packages/pricing/     Pricing engine, with unit tests
packages/vision/      Sends photos to the AI and reads its answer
packages/server/      Local test server (development only)
supabase/             Database tables, security rules and server functions
```
