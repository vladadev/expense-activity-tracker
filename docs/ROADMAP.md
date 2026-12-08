# Roadmap

The living plan. Updated as work lands, not written once and left to rot — if
this file disagrees with the code, the file is wrong and gets fixed.

Status: `[ ]` not started, `[~]` in progress, `[x]` done, `[-]` dropped with
the reason kept.

Last updated: 8 December 2026

**Deploying phase 1:** run the migration BEFORE the new backend goes out.
`cd backend && npm run migrate:memberships -- --prod`, from a machine with the
production URI. The old code ignores the collection entirely, so there is no
window where anything is broken; deploying first would leave members lists
empty until it ran.

---

## Where the project stands

Version 1.2.0 on two phones, in daily use by two people. Backend on Render,
MongoDB Atlas M0. 51 backend tests, 52 mobile tests, ESLint in CI, Sentry with
readable stack traces on both sides. Offline reading and writing work. Not yet
on Google Play.

The goal has changed: what was built for two people is becoming a product for
strangers. Everything below follows from that one change.

---

## Dependencies and security

`npm audit` compares the exact version of every package installed (about 1070
in `mobile`) against a public list of known flaws. A
finding means "this version is known to have a hole", not "someone used it".
What matters is **where the package runs**: on the Render server, inside the
app on the phone, or only on the machine that builds the app.

Audited on 8 December 2026. Highest priority first:

- [x] **1. Deploy the backend fixes to Render.** Live since 8 December 2026,
      21:41, commit `69a3ae9`, started by Auto-Deploy; the build took 30
      seconds and `/health` answers. Worth knowing from it: **Auto-Deploy is
      on, but Render only redeploys when something under `backend/`
      changes.** The fifteen mobile and docs commits between 30 September and
      this one deployed nothing, which is right. So a push to `main` that
      touches `backend/` IS a production release.

      Its log shows `Sentry: error reporting enabled` in red. That is not an
      error: it is a plain `console.log` in `backend/src/config/sentry.js`,
      and Render colours any line containing the word "error".
- [ ] **2. Ship the axios fix to the real app.** `axios` is the one flagged
      package that runs inside the app itself (every request goes through it),
      updated 1.19.0 → 1.22.0, with `follow-redirects` under it. Plain
      JavaScript, so an OTA carries it. It reaches Pond (test) with the next
      `ota:design`; the real app gets it with the next publish to `preview`,
      which does not need to happen for this alone: the flaws need an attacker
      to control objects passed into a request, and this app builds its own.
- [ ] **3. Full `npm audit fix` in `mobile`, but only together with a new
      native build.** 59 findings remain (2 critical, 16 high), and
      nearly all of them are build tools that run on this computer, not in the
      app: `cross-spawn`, `shell-quote`, `tar`, `ws`, `undici`, `node-forge`
      and the like. The fix was tried and reverted on 8 December: it also
      moves `expo` 54.0.36 → 54.0.38 and `expo-constants`, which have native
      code. The APKs on the phones were built with the old ones, and
      `runtimeVersion` is `appVersion`, so an OTA would be accepted by a binary
      whose native half no longer matches its JavaScript — nothing would stop
      it and nothing would test it. Do it the next time an APK/AAB is built
      anyway (at the latest, the production build for Play), then run
      `npx expo install --check`, which already asks for `expo-updates`
      ~29.0.20 once `expo` moves.
- [ ] **4. `postcss` needs Expo SDK 58.** Its only fix is a jump of four SDK
      versions. It is part of upgrading the SDK, a decision of its own with its
      own testing, not a security fix. Used only while building.
- [ ] **5. `node-cron` 3 → 4 on the backend.** The 4 remaining backend findings,
      all moderate, are `uuid` under `node-cron`. The flaw is in a code path
      that takes a buffer, which `node-cron` does not pass, so it is not
      reachable here. Version 4 changes the API; do it when touching the
      scheduled jobs, and check the backup schedule still runs.
- [ ] **6. One Node version everywhere.** `SETUP.md` says 22.20.0, this desktop
      runs 26.13.1, `engines` allows anything from 22, and which one Render
      uses is not written down. Read it off the Render dashboard, write it in
      `SETUP.md`, and use the same locally.
- [ ] **7. The 102 ESLint warnings in `mobile`.** None are errors: unused
      variables and `eslint-disable` comments that no longer disable anything.
      Clear them file by file when a file is touched anyway, not as one large
      change.
- [ ] **8. Audit again** at every native build and otherwise about once a
      month: `npm audit` in both folders, then this list.

Done on 8 December 2026:

- [x] **Backend:** `npm audit fix`, nothing moved past its allowed range. 12
      findings → 4, every critical and high one gone: `mongoose` 8.24.1 →
      8.24.12, `proxy-addr` 2.0.7 → 2.0.8 (this app sets `trust proxy` and
      rate-limits per IP, so a spoofed IP was the most relevant of them),
      `body-parser` 1.20.5 → 1.20.9, `compression` 1.8.1 → 1.8.2. The
      `mongoose` flaws are in `sanitizeFilter`, which this code does not use;
      the filters it builds from user input take route params, which are
      always strings, and the email, which is lowercased first and so cannot
      be an object. 67 of 67 backend tests pass against the dev database.
- [x] **Mobile:** `axios` only, see item 2. 195 of 195 tests, 0 ESLint errors.
- [x] **`@sentry/cli`.** npm warns that its install script was not run. It
      does not need to be: the program comes from the separate
      `@sentry/cli-win32-x64` package, and `npx sentry-cli --version` answers
      2.55.0, so the source-map step of `ota:design` works. The warning is
      harmless on Windows.

---

## Phase 0 — Before anyone else sees it

Small, and none of it optional.

- [x] **Take the two names out of the code.** Done. Colour now comes from a
      member's position in their household rather than from their name, so two
      people in one household can never share one — a hash cannot promise that.
      `usePersonColor()` replaced the old plain function across 14 files, the
      member list is sorted by id on the server so the order cannot drift, and
      9 tests cover it. Vladimir and Tijana keep the exact colours they had,
      being first and second in their household.
- [x] **Decide the Render plan.** Already on the paid plan at 7 USD a month,
      and has been from the start, so the service does not sleep. Nothing to
      do; noted here because a sleeping free tier would have looked like a
      broken app to a first-time user.
- [ ] **Open the Google Play developer account.** 25 USD once. Does not depend
      on the name or the code, and identity verification can take days, so it
      is the one thing worth starting before it is needed.
- [ ] **Start a list of twelve testers.** See the release plan below: they are
      the part that cannot be hurried later.

## Phase 1 — One person, many households

The largest change in the plan, and it comes first because the new interface
has to be drawn on top of it. Doing the interface first means drawing every
screen twice.

- [x] **Many households per user.** Smaller than it looks: `req.householdId`
      is assigned in exactly one place, `backend/src/middleware/auth.js`, and
      the 88 uses across 11 routes only read it. Change how that one value is
      resolved and no route changes at all.
      - **Membership lives in its own collection**, not an array on the user.
        A record per person per household, with `joinedAt` and `leftAt`. The
        array cannot say when someone joined *this* household, which is what
        decides their colour, and it cannot remember a former member, which is
        what the leaving rule needs.
      - **The request carries the household** in an `X-Household-Id` header,
        checked against membership on the server. Not a server-side "active
        household", because of the offline queue: a write made in one household
        and sent days later must land where it was written, not wherever the
        user happens to be standing when it finally goes out. It also lets two
        phones look at two different households, and leaves the token alone.
      - **`cachedGet` keys must include the household.** They do not today, so
        switching would show the other household's figures out of the cache
        until the network answered. Same change, plus clearing on switch.

      Done on the server: a `Membership` collection, an idempotent migration,
      the header resolved and checked in `auth.js`, `GET /api/households` and
      `POST /api/households`, joining that adds instead of moves, leaving that
      marks rather than deletes, and members listed in join order. No route was
      touched, as expected. 15 new tests, 67 in total.

      Done in the app: `HouseholdContext` holding the list and the active one,
      remembered per account; the header added in the axios request
      interceptor, so a queued write keeps the household it was written in;
      the household in the cache key, with a test for the leak that would
      otherwise have shown one household's figures in another; and colours
      refetched on switch, since a person can be first in one household and
      third in another.
- [x] **Switching households in the app.** Chips on the household screen, one
      per household with its member count, and a form to start another. Joining
      by code is no longer hidden once a household is full: joining now adds a
      household rather than moving between them, so it has to be reachable
      from anywhere. Good enough to use, and deliberately plain — phase 2
      decides where a switcher really belongs.
- [x] **Solo is the default.** A household of one no longer shows the
      machinery of sharing: no personal-versus-shared choice when adding an
      expense or a saving, no mine/theirs/both tabs on finances, no split under
      a day's total, no person filters. `isSolo` comes from the active
      household's member count, and an unknown count counts as not solo —
      hiding a feature from a couple who use it is the worse mistake.
- [x] **What personal-versus-together means alone.** It disappears from the
      interface and stays in the data, so nothing needs migrating if somebody
      joins later. Every expense a solo household records is personal.

      Two filters were also wrong for couples, not only for people alone: the
      person chips appeared whenever there was at least one person in the
      data, so a filter offering "everyone" and a single name was three taps
      that changed nothing. They now need more than one.
- [x] **Raise `MAX_MEMBERS`.** Now 6. The test that checked a full household
      refuses invites reads the limit from the code rather than assuming two,
      so it will not need editing again.
- [x] **Decide what happens to a leaving member's records.** They stay with
      the household. Leaving now marks the membership rather than deleting it,
      so a shared cost keeps its author and the months it belongs to keep their
      totals. A test asserts exactly that.

## Phase 2 — The interface

**The shape of the app, decided before anything is drawn.** Five tabs today —
Calendar, Statistics, Finances, Lists, Settings — of which two are not
destinations at all. Statistics is the analysis of the data Finances already
shows, and Settings is opened once a month while taking the same room in the
bar as the tab opened daily. That is why Statistics reads as the worst screen:
it is not badly drawn, it has no job, and a screen with no question to answer
collects everything.

So:

- **Statistics stops being a tab** and becomes the second face of money:
  where we stand now, and how it has been. Same data, one place.
- **Settings moves to a gear in the header**, beside the bell already there.
- **A new home screen takes first place** — neither the calendar nor the
  finances, but the answer to "where do we stand and what is coming": this
  month against income, what is on today and tomorrow, and one large button to
  add an expense.

The bar becomes **Home · Calendar · Money · Lists**. The calendar first said
this was a planner with money attached; finances first said the opposite. The
app is for both, equally, and only a home screen showing both tells the truth
about it.

Not a redraw of the old screens. A design system first, then screens built
from it.

**The rule, decided:** character lives everywhere there are no numbers —
onboarding, empty states, the household screen, celebrations, errors. Where an
amount is on screen, it is calm and sharp, the way Revolut and Wise are.
Duolingo and Monobank both work exactly this way.

The work of this phase is tracked in **`docs/REDESIGN.md`**, which carries the
screen-by-screen list, the order, how it ships and the rules it is held to. Two
files describing the same work drift apart, so this one keeps the shape of the
project and that one keeps the work.

What this phase has to end with, and the measure of whether it is finished:

- four tabs, **Home · Calendar · Money · Lists**
- statistics folded into money rather than standing alone
- settings reached from a gear in the header
- every screen on the Pond palette, in both themes

## Phase 3 — Joining without being told how

- [ ] **Empty states that teach.** Not "no expenses yet" but one large button
      and a sentence. Cheapest of the three and the most effective.
- [ ] **A guided first entry.** One thing only: add your first expense.
- [ ] **At most three coachmarks**, each on the screen it belongs to and the
      first time only. Not a tour at launch.
- [ ] **Shorten the existing intro slider** to three screens, ending in that
      first expense.

## Phase 4 — Money

Deliberately last. The app stays free until it is finished; a paywall follows
only if there is demand to convert.

- [ ] **RevenueCat**, not direct Play Billing (too much upkeep for one
      developer) and not Stripe (forbidden for digital goods inside the app,
      grounds for suspension).
- [ ] **Subscription status belongs to the household**, not the user, since the
      people in one share the data. `requireAuth` selects only `name household`
      today and will need the status too.
- [ ] **The free line:** free is one household, up to two people, everything
      working. Paid is more households, more members, export, themes, extras.
- [ ] **Around 2.50 EUR a month or 20 EUR a year**, annual pushed hard. A
      lifetime purchase near 35 EUR early on is worth considering: someone who
      paid files bug reports.

## Releasing

Publishing is not a button pressed when the work feels done. A personal Google
Play account has to run a **closed test with at least twelve testers, enrolled
continuously for fourteen days**, before it may even apply for production
access. Verify it in the Play Console, but plan as though it holds.

The package name — `com.something.name` — is chosen when the app is first
created in the Play Console and **can never be changed afterwards**. The store
listing name can change freely; the package name is permanent. That is why
nothing is published until the name is settled.

| When | What |
|---|---|
| During phase 1 | Settle the name. It needs no code and blocks everything else. |
| Now | Open the developer account, and start collecting the twelve testers. |
| End of phase 2 | Create the app with its final package name, begin closed testing. |
| During phase 3 | The fourteen days run while onboarding is being built. |
| After phase 3 | Production. |

### What is left

Prepared already, in `PLAY_STORE.md`: the data safety answers derived from the
code, the four permissions with the rest blocked, the Serbian store
description, the category and age guidance, and the build and submit commands.

Outstanding, and all of it on Vladimir except where noted:

- [ ] **Developer account**, 25 USD once. Identity verification takes days.
- [ ] **Twelve testers**, named and willing to keep the app installed for the
      fourteen days. The only item that cannot be compressed later.
- [ ] **The name**, and with it the permanent package name.
- [ ] **Public privacy policy URL.** The page is generated from `PRIVACY.md`
      into `docs/public/`; GitHub Pages needs enabling and the URL writing into
      `app.json` under `extra.privacyPolicyUrl`.
- [ ] **Screenshots**, at least two and better four to eight, at phone
      resolution. Wait for the new interface — screenshots of the current one
      would be replaced within weeks.
- [ ] **Feature graphic**, 1024x500.
- [ ] **Store icon**, 512x512 PNG.
- [ ] **A production build** — an AAB rather than an APK:
      `npx eas-cli build --platform android --profile production`. The profile
      already auto-increments `versionCode`, which Play requires to differ on
      every upload.
- [ ] **Signing** is handled by EAS; Play takes the key on first upload.
- [ ] **Verify the twelve-tester rule still holds** in the Play Console, and
      that Serbia is a supported merchant country — the second one decides
      whether subscriptions are possible at all.

---

## Decided, and not to be relitigated

- **RevenueCat** for subscriptions
- **Free while unfinished**, paywall later
- One active household at a time, switching between them
- Solo users are first class, not a degraded couple
- Character around the data, calm at the numbers
- **No bank connection.** Serbia sits outside PSD2 and its banks have no public
  open-banking APIs; the EU route through an aggregator carries real regulatory
  and security weight for a side project. Revisit only with EU users and a
  reason.
- **Scope:** money already spent or received, and the arrangements between
  people who live together. Not bank links, not financial advice, not bill
  splitting between friends, not investments or crypto.
- English and Serbian only. More languages when users ask for them.
- Four tabs: Home, Calendar, Money, Lists. Statistics folds into Money,
  Settings moves to the header
- Money and plans are equal halves of the product, not one with an extra
- A member who leaves keeps their history with the household; they lose
  access, the household does not lose its past
- Membership is its own collection, with `joinedAt` and `leftAt`
- The active household travels in a request header, never as server-side state
- Nothing is published until the name is settled, because the package name
  that comes with it is permanent

## Open questions

- **A new name.** **Pond** is a candidate, not a decision — deliberately not
  settling on the first idea. Whatever it becomes has to be free in the Play
  Store with a domain available, and it has to be decided before the app is
  created there, because the package name that comes with it is permanent.
- ~~What happens to a leaving member's records?~~ **Settled: they stay.**
  Deleting them would rewrite history — a shared expense from March would
  vanish from March and that month's total would change. The code already
  behaves this way: `POST /households/leave` moves the person into a fresh
  household of their own and touches no records. What is still missing is the
  interface saying so, marking them a former member rather than a member.
- ~~Are activities half the product or an extra?~~ **Settled: equal halves.**
  The app is for everything a household shares, money and plans alike. That is
  how it gets described in the store, and neither half may be designed as an
  afterthought of the other.
