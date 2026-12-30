# Contributing

## Local setup

Use Node.js 22 or newer, run `npm install`, apply local D1 migrations with `npm run db:local`, and start the Worker with `npm run dev`.

## Before a change

- Keep account, request, and moderation authorization checks on the Worker.
- Add an additive D1 migration for schema changes. Review data retention and account deletion behavior before changing foreign keys.
- Keep secrets out of tracked files and commit only `.dev.vars.example` placeholders.
- Keep public copy accurate to the current behavior.

## Checks

Run `npm run check` and `npm test`. Pull requests should explain behavior changes, data handling changes, and any migration or deployment steps.
