# Duo Tracker — what any Claude session needs to know first

This file is read automatically by Claude Code at the start of every session,
on every machine. It exists because Vladimir works on this project from more
than one computer (desktop, laptop, office), and Claude's own memory lives on
the disk of the machine it ran on — it does not travel. **What must be known
everywhere goes here, in the repository.** When something is agreed that a
future session on another machine would need, write it here or in `docs/` and
commit it in the same turn.

Talk to him in Serbian (Latin script). Code, commits and docs are in English.

## The project

An expense and activity tracker that started as a private app for one
household of two and is being taken to the Google Play Store, possibly paid.

- `mobile/` — Expo SDK 54, React Native 0.81. Tests: `npx jest` (876 passing
  as of December 2026), lint: `npx eslint src`.
- `backend/` — Express + Mongoose on MongoDB Atlas. `npm run dev` runs it
  locally against the dev database; `npm test` uses node:test and refuses any
  database not named `-dev`/`-test`. Production is on Render with
  Auto-Deploy: **a push to `main` that touches `backend/` goes live within a
  minute**; pushes touching only `mobile/` or `docs/` deploy nothing. Ask him
  before pushing a backend change.
- `docs/` — the real record. Read before changing direction:
  - `REDESIGN.md` — **the working list for the redesign**: what is done, what is
    next, in order. Start here when asked "where were we".
  - `ROADMAP.md`, `ARCHITECTURE.md`, `SETUP.md` (fresh machine), `PLAY_STORE.md`,
    `PRIVACY.md`, `BACKUP.md`, `ERROR_REPORTING.md`.
- GitHub: https://github.com/vladadev/expense-activity-tracker (branch `main`).

## The redesign ("Pond"; the app is now called "Pond Keep")

Since **1.3.0 (22 December 2026) the redesign is the real app**: Pond Keep
(`com.vladimir.expenseactivitytracker`, EAS channel **`preview`**), used by
both people in the household. Fixes to it go out with
`cd mobile && npm run ota:preview -- "what changed"` — that reaches both
phones, so try a change in the test build first.

The test build, **Pond Keep (test)** (`…expenseactivitytracker.design`,
channel **`design`**), installs beside it for trying things:

```
cd mobile && npm run ota:design -- "what changed"
```

The test build was rebuilt on 1.3.0 on 24 December 2026 (EAS build `f073ad01`)
and receives updates again; a copy installed before that is on runtime 1.2.0
and does not. Builds upload only what is committed (`requireCommit` in
`eas.json`), so commit first. `IS_DESIGN` is now always true; the old screens
behind `!IS_DESIGN` are dead and to be removed in their own change.
`IS_TEST_BUILD` tells the two builds apart.

The design canvas, "Pond — design system and screens", is a claude.ai artifact:
https://claude.ai/artifact/FZPPbbmEo6aRk3ub8v7CgQ

## Rules he has set for working on this

1. **Explain what and why.** He is strong on product and app features but new
   to infrastructure. Explain any infra term before using it, with numbers from
   this project; push back honestly instead of agreeing.
2. **Three things move together: code, canvas, `docs/REDESIGN.md`.** A UI change
   is unfinished until the matching artboard on the canvas is updated, and any
   change to the plan is written into `REDESIGN.md` in the same turn. He edits
   the canvas himself — read it before changing it, never overwrite his version.
3. **Verify before declaring something impossible, and before shipping a visual
   untested.** Check the versioned docs. Say plainly what is verified and what
   still needs confirming on his phone. His technical guesses have been right.
4. **When he says a fix did not land, check delivery first.** Ask for the update
   id at the bottom of Settings (or have him force a check) before touching code
   again — he was once several publishes behind without knowing.
5. **Don't build for monetization ahead of time**, but when a new feature stores
   data, give it a `household` field from day one.
6. **Approvals are asked for, never waited for.** He should not have to know
   or remember that something needs his OK. When work reaches a point that
   does, stop there and end the message with that one question, saying what
   happens on a yes. When there are several such points ahead, list them up
   front and say that he will be asked at each.

## Decisions already taken — don't reopen without a reason

- Modular monolith, not microservices. First extraction candidate, only when
  needed: notifications.
- Leaving a household revokes access but keeps the records.
- Categories are free text and do not translate with the language switch; by
  design.
- No `/api/v1` versioning while all clients update over OTA.

## Secrets — never in git

`backend/.env` (`MONGODB_URI`, `JWT_SECRET`, `PORT`, `SENTRY_DSN`, `SMTP_*` +
`MAIL_FROM` for the mails about accounts, and `TWO_STEP_KEY` for the second step
at sign-in; losing or changing that one makes everybody's codes useless) and
`mobile/.env.local` (`SENTRY_AUTH_TOKEN`) are copied by hand onto each machine
from his backup. The Android signing key lives on the EAS servers. If one of
these is missing on the current machine, say so rather than working around it.

## Working from more than one computer

- Before leaving a machine: commit and push. On arriving at another: `git pull`.
  Anything only on one disk does not exist for the others.
- Expo login on each machine: `npx eas-cli@latest login --browser` (his Expo
  account signs in with Google and has no password).
