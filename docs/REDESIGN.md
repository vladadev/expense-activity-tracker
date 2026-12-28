# The redesign — what is done and what is left

The working list for the Pond redesign. It is updated **every time** the plan
changes, in the same turn the change is agreed, so that at any moment this file
and the app agree about what remains.

Three things must stay in step, and a change is not finished until all three
are: the **code**, the **canvas**
(["Pond — design system and screens"](https://claude.ai/artifact/FZPPbbmEo6aRk3ub8v7CgQ)),
and this file.

Status: `[ ]` not started, `[~]` in progress, `[x]` done, `[-]` dropped with
the reason kept.

Last updated: 12 December 2026

---

## How it ships

**Moved across on 22 December 2026, in 1.3.0.** The redesign is the real app,
Pond Keep, on the `preview` channel both phones listen to; it arrived as one
new APK installed over the old app (same package, same signing key: the login
and settings stay). Version 1.3.0 means no update published since reaches the
old 1.2.0 installs, so nothing changed on a phone until the APK was installed.

The APK: EAS build `db1ebeea` (preview profile, commit 9216e02). Walked on the
emulator before handing over, in "Test domacinstvo", every test entry deleted
after: install, name and icon in the launcher, opening scene into the welcome
screen, sign-in, Home day and night, an expense, an income with decimals, a
plan with its reminder switching on by itself and kept on reopening, a jar
deposit, Analysis, the calendar and its list, a list quick-add with a price,
checking off and deleting bought, Settings showing 1.3.0, a cold start keeping
login and theme. Not testable there: installing over the old 1.2.0 app (Expo
no longer keeps that APK; same package and key is the standard update path —
his phone goes first, hers after), and push notifications with a tap that
opens the item (the emulator does not register for push).

A fix to the app in use:

```bash
cd mobile && npm run ota:preview -- "what changed"
```

Trying something first, in the test build beside it:

```bash
cd mobile && npm run ota:design -- "what changed"
```

The test build needs a fresh `eas build --profile design` first: the one
installed is on 1.2.0 and gets no 1.3.0 updates.

What moving across changed in code: `IS_DESIGN` is always true;
`IS_TEST_BUILD` marks the test build, which alone restarts on an update (the
real app applies one the next time it is opened, never under someone typing);
old stored themes (`light`, `darkBlue`…) resolve to day or night
(`resolveTheme`); the real app is named Pond Keep with the lily-pad icon and
notification icon. Left for later: removing the dead `!IS_DESIGN` screens; the
lily pad on the system's first frame (needs `expo-splash-screen`, a native
module, not risked in the switch); the Android identifier before Play.

---

## The order of what is left (agreed 12 December 2026)

One list, in the order he wants it done. The sections further down hold the
detail; this is the queue.

1. ~~**Money: savings and the transactions list.**~~ Built 12 December as
   "A + jars" (see From Money below). Items 2, 2a, 3 and 4 are built too; next is item 5.
2. ~~**The plan form, its time and reminder rows.**~~ The chips scroll sideways,
   so "Dan ranije" and "Drugo…" are cut off and have to be found; and a new
   plan starts with no time and no reminder, which is not what most plans
   want. Redesign so every choice is visible without scrolling and a sensible
   time and reminder are set from the start. Not before item 1.
   **Proposal drawn 15 December** (canvas row "Plan — vreme i podsetnik bez
   prevlačenja"): A, segmented time and a reminder switch, the segments under
   it only while it is on, each choice showing the exact moment; B, two rows
   that say their value and open a sheet listing each choice with its exact
   moment; C, two tiles, the reminder tile amber when on. Recommended: A. New
   plan default proposed: all day, reminder on at 09:00 that day; picking a
   time moves an untouched reminder to an hour before. **Chosen A and built
   15 December** (OTA 01a27895): `components/plan/Segments.js`, the switch is
   `PondSwitch`, `planForm.defaultReminder` / `reminderShort` (tested). One
   change from the drawing: the default reminder is on only while its moment
   is still ahead — the server sends any reminder whose moment has passed at
   once (`reminders.js`, `reminderAt <= now`), so a plan for this morning made
   in the evening would otherwise ping the whole household on save. A moment
   the user picks that has passed says "zvoni čim sačuvaš" instead of a date.
2a. ~~**One button system.**~~ He found the buttons inconsistent across screens:
   today there are seven shapes (radius 10/12/14/16/22, heights 42-54, tinted
   tiles, dashed outlines). Proposal drawn 15 December (canvas row "Dugmad —
   jedan stil, dva tipa po funkciji"): every button a pill in the same green
   and font, in two kinds by what they do. "Add" (44 high, icon + word,
   right-aligned, floating over scrolling lists) starts something: Home,
   Money, Calendar (replaces the two tinted tiles), agenda, jar, Lists, the
   retry after a failed load. "Decide" (52 high, full width, Cancel 1 : Save
   2) finishes a form or sheet: the forms, the jar sheet, new list, login,
   household. Filled = the main action, outlined = the other. Secondary links
   stay text. Design build only. **Chosen and built 15 December** (OTA
   01a27895): `components/buttons/AddButton.js`, `DecideButton.js` (+
   `DecideBar`); the shape is `button` in `theme/scale.js` — he leans towards
   squarer corners, so that is the one place to change after he has seen it
   on the phone. Applied to: FormScreen footer, Home, Money, under the
   calendar, agenda, jar and its sheet, new-list sheet, new-category and
   list-picker sheets, LoadFailed retry, login, onboarding. Not applied:
   Settings and the household screen (item 3 redesigns them whole); the plan
   form's tinted "Obriši" row. "Uplati" in the jar is now green, not gold.
   With it, the Lists home: "+ Nova lista" is an Add button, and the grey
   "Završene · 1 ›" chip is a list-style row ("Završene liste", names, count,
   a chevron that turns) that unfolds the finished lists inside its card —
   he found the chip plain and not obviously tappable.
3. ~~**Settings, the household, the activity log**~~ (from the gear).
   **Proposal drawn 15 December** (canvas row "Podešavanja, domaćinstvo i
   istorija aktivnosti — tri pravca", boards SettingsA/B/C, HouseholdNew,
   ActivityNew). Today: five identical green buttons, so nothing says what
   changes in place and what opens a screen; language and currency are
   chips; the activity log says "no activity" when it could not load (a
   screen-states bug). A, grouped cards (Look / Household / Account), theme,
   language and currency as small segmented controls in place, a chevron on
   everything that opens a screen. B, the household first: a hero card with
   the two of you and "Invite", the last three changes under it, the rarely
   changed settings lower. C, a membership card ("Pond · članska karta",
   stamp, a tear-off "invite" stub) over A's grouped list — the same
   skeuomorphic family as the receipt and the calendar leaf. For all three:
   the household screen as a list of households, members in their colours,
   the invite code as a perforated ticket, "Leave" in red at the bottom; the
   activity log in the notifications' language (record icon + person dot,
   amount, "was …" for edits, struck through when deleted, filters, a tap
   opens the record, logins only under "Account", a real failed state); the
   new button system. The audit log already stores amount, category and
   title per action (`details`), so no server change is needed.
   **Chosen: C, built 15 December** (OTA 01a278c1). He asked for the
   activity log's filters to be less plain than a row of chips: they are
   now five tiles (All, Money, Plans, Lists, Account), each with its icon,
   colour and count, the chosen one filled (outlined by night, like the
   switches). New files: `SettingsPondScreen`, `HouseholdPondScreen`,
   `ActivityLogPondScreen` (swapped in by `IS_DESIGN` in the navigator, so
   the app in daily use keeps the old screens), `components/settings/`
   (MemberCard, Group/Row/MiniSegment), `components/feed/FeedRow` (the
   bell's row, moved out so the log shares it) and `FilterTiles`;
   `utils/activityFeed.js` with tests (kind per record, counts, days,
   what opens, the card's number). Deviations from the drawing: no "Pond"
   on the card (the name is not final); the card number is the order you
   joined the household in; "Change password" sits in its own Account
   group; the theme is a small Day/Night control, so the water strip with
   the sun and moon crossing is gone from Settings (say if it is missed);
   the invite has only "Send", since the share sheet already offers Copy
   and a clipboard module would need a new APK; the tile counts cover the
   last 200 changes, which is all the server returns. Fixed on the way: the
   household screen sat on its skeleton forever when the read failed, and
   the log showed "no activity" for a failed read. Known: a deleted list
   *section* reads "List deleted", because the log does not record whether
   a category had a parent.
4. **Notifications.** Proposal drawn 14 December (canvas row "Obaveštenja —
   redizajn, i dodir vodi na stavku", boards NotifList, NotifBurst, NotifTap,
   NotifPush). **Built 14 December** (OTA 01a27618, server 6f3d958):
   `NotificationsFeedScreen` (design build only; the real app keeps
   `NotificationsScreen`), `utils/notificationFeed.js` (grouping, filters,
   sections, tap target) and `utils/openNotification.js` (reads the record and
   opens it in its tab), `NotificationTapHandler` for pushes. Server: GET /:id
   for expenses, income, savings and list items; pushes and reminders carry
   `{ entityType, entityId(s), household, action }`; partner pushes go to every
   active member (activity in a second household used to reach nobody).
   Differs from the drawing: amounts carry the currency, the whole group row
   expands, back from an opened record lands in its tab, the jar opens but the
   deposit is not marked, a bought item opens with "bought" unfolded. Checked
   on the emulator (expense, plan and list opened, nothing saved). Not
   checked: a tap on a real push (the emulator gets none), the "deleted since"
   and household-switch toasts (covered by tests only).
   - Rows in the Money style: category tile with the person's dot, title,
     what happened and when, amount on the right, › when it can be opened.
     Grouped by day; unread rows keep a green dot. Filters Sve · Novac ·
     Plan · Liste.
   - Several actions by one person within a few minutes fold into one row
     ("Tijana · 3 nova troška", sum), which expands.
   - A tap opens the record where its own tab would: expense or income
     form, the person's jar, the plan, the list. An edit shows what it was
     ("bilo 500"); a deletion is struck through and opens nothing; a record
     deleted since says so; one from another household switches to it first.
   - What it needs: the bell list already has `entityType` and `entityId`
     from the audit log. The server has a single-record read only for
     events, so expenses, income and savings need one (or the phone looks in
     what it already loaded). Pushes carry only title and body today; to
     open the record from the lock screen they must carry
     `{ entityType, entityId, household }`. Both are backend changes: ask
     before pushing.
5. **The login screen.** Proposal drawn 17 December (canvas row "Prijava —
   prvo što svako vidi, tri pravca", boards LoginA, LoginB, LoginC, LoginC2).
   Today: a wallet icon, the title, a Login/Sign-up switch and three fields on
   an empty page — it works, but says nothing about the app to someone who
   just installed it from the store. A, the pond at night: Home's scene and
   frog on top, the form a sheet rising from the bottom. B, the membership
   card: the form is a perforated card, the fields lines on paper, the same
   family as the receipt, the calendar leaf and the Settings card. C, a
   welcome first (what the app is for, in three rows, then "Napravi nalog" /
   "Već imam nalog"), the form after it as a sheet; C2 is sign-up with a
   partner's invite code. For all three: "Unesi pozivnicu" lets a new account
   join the partner's household at sign-up (today: sign up, then find the
   household screen, then type the code) — the existing `/households/join`
   can be called right after register, no server change; showing "Tijana te
   zove u …" BEFORE the account exists would need a small public preview
   route (server). No "forgot password": the server cannot send email, which
   is a separate decision (an email service), not drawn.
   **Chosen: C, with a forgotten password, built 17 December** (OTA
   01a28510). `LoginPondScreen` (design build only; the real app keeps
   `LoginScreen`): the welcome, then sign-in, sign-up and the forgotten
   password as one sheet over it, the phone's back button closing it. By
   night the sheet is the raised surface and the fields sink into it.
   Sign-up takes a partner's invite code (cleaned of case, dashes and
   spaces, `utils/authForm.js`, tested) and `AuthContext.register` joins
   that household before `user` is set, so the first draw lands there; the
   result reaches a toast through `utils/pendingNotice` + `PendingNotice`,
   because the toast host lives in the signed-in tree. No privacy-policy line
   yet (its URL does not exist). The household's name is not shown before
   sign-up (that needs a public preview route).
   Forgotten password (server commit 3cf7254, deployed 17 December; mail
   through Gmail SMTP with an app password, set in Render's Environment on
   18 December, and a real code reached his inbox the same day): `POST /auth/forgot-password` mails a
   6-digit code, stored as a hash, good for 15 minutes and five tries, one
   mail a minute, the same answer whether or not the account exists;
   `POST /auth/reset-password` sets the password and signs in. Mail goes
   through any SMTP service (`utils/mailer.js`, nodemailer; `SMTP_HOST`,
   `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`); without them the
   server answers "email is not set up". A new password (reset or change)
   ends every other session, 18 December: the token carries the account's
   `tokenVersion`, a new password raises it, `requireAuth` refuses an older
   one with `code: 'password-changed'`; tokens from before carry none and
   count as 0, so nobody was signed out by the deploy. Change-password hands
   the changing phone a fresh token (`AuthContext.changePassword`, with
   `pauseRevocation` so its own background requests cannot sign it out in
   between). Any refused token mid-session now signs out on the spot
   (`api/sessionRevoked.js`, tested) instead of leaving every screen on "could
   not load" until the next launch; the Pond sign-in opens with the address
   filled in and says why. The real app gets none of the app side until the
   redesign moves across: there, changing the password signs that same phone
   out at its next launch.
   Checked on the emulator, night, through a temporary emulator-only build:
   the welcome, sign-in, the invite field, the forgot sheet (it reached
   "email not sent", since the live server has no route yet), back closing
   the sheet. Not checked: sign-up and sign-in submitted (no test account,
   no password), the code step, the day theme.
6. **Lists: carrying an item** (reorder, or into another section), owed
   before the move to the real app.
   Proposed 18 December, row "Liste — prenošenje stavke (stavka 6)" on the
   canvas: a long press picks the row up (no handle, as the lists on the
   Lists home), the other rows part to show where it lands; over another
   section's heading the heading lights up with "Pusti ovde" and a drop there
   puts it at that section's end; a folded section opens after about half a
   second; above the first heading means no section. Moving to another
   section shows "… → Kupatilo · Vrati"; a reorder inside one does not. In
   "Po ceni" only a move between sections is possible (the price places it).
   Bought items are not carried. A first-time hint, as on the jars. The
   server needs nothing new: `PUT /items/reorder` and the item's category.
   Compared and not recommended: an edit mode from ⋯ with grip handles.
   **Built 18 December** (OTA 01a2881e): `utils/carryItem.js` decides where a
   drop lands and what it does (tested), `components/lists/useCarryItems.js`
   carries the row as a copy over the list, `CarryHint` is the first-time
   hint. Two differences from the drawing: in another section a green line
   marks the place instead of the rows parting (the card would have to grow
   under the finger); a folded section does not open while hovering — the
   item lands at its end and the section stays folded.
   Checked on the emulator in "Test domacinstvo": a reorder in one section;
   a move into a new section (lit heading, "Sapun → Kupatilo · Vrati", Vrati
   puts it back where it was); a move out of a section into the list itself;
   "Po ceni" (moving in place snaps back with the message); the hint gone
   after the first carry. Probe section deleted, order restored.
   Found and fixed while checking: dropping among another section's rows
   crashed the app (the line position read a row that was not there; now
   `lineAt`, tested); the drop stuck after switching to "Po ceni" (the
   gesture kept the old order); toasts fell behind the tab bar after
   leaving another screen (a screen left behind reset the toast's height
   after the new one set it; now only the latest claim may — `liftClaims`,
   tested — which fixes it on every screen with the quick-add bar).
   Not checked: auto-scroll on a long list (no list long enough), To-Do.
7. **Onboarding**: empty states that teach, a guided first expense.
   Proposed 18 December, row "Uvod za nove korisnike (stavka 7)" on the
   canvas. A: a "Prva tri koraka" card on Home in place of the month card
   for a new household — add income, the first expense, invite the partner —
   ticked from the data itself (any income, any expense, a second member),
   in any order; "Sakrij" ends it; when all are done the month card returns.
   The first expense gets three short hints on the receipt, once, without
   dimming; for a one-person household "Čije" is Lično with no switch. A
   partner who joins by code sees two steps and a line on what is already
   there. C: every empty screen gets the sitting frog, one sentence on what
   goes there and one action (Novac list, jar, a calendar day, the first
   list with one-tap starters, Analiza); a failed read keeps "Nije
   učitano". B, a dimmed tour of five bubbles, drawn only to compare.
   Recommended A + C. On-the-spot hints stay at three, and exist already.
   The old three-slide intro goes: the welcome before sign-in says it. The
   server needs nothing.
   **Built 18 December, A + C (OTA 01a2884b).** "New" means the person joined
   this household in the last 14 days (`utils/firstSteps.js`, tested): the
   card is decided once per person and household and remembered on the
   phone, so "Vladimir & Tijana" and any older household never see it.
   Steps count what the viewer entered since joining; invite is done once
   anyone else is a member. "Pozovi partnera" makes a code if none is valid
   and opens sharing. The three hints sit inside the receipt, light at night
   and dark by day (dark on dark was unreadable); the save message reads
   "Prvi trošak je upisan". Empty states: `EmptyState` (frog, sentence,
   action) on Money, the jar, a calendar day, notifications, the activity
   log, Analiza ("Upiši trošak") and an empty Lists tab (one-tap Namirnice /
   Za stan / Pokloni; To-Do: Kućni poslovi / Obaveze). The old slides are
   skipped in Pond. Differs from the drawing: no faint row outlines on an
   empty Money list (the floating buttons already say it), the first-expense
   message is the normal toast with new words, no waving frog yet.
   Checked on the emulator in Test domacinstvo, night, with a temporary
   build that forced the card there (the household is older than 14 days):
   the card with income ticked, the guided form (left with Otkaži, nothing
   saved), "Pozovi partnera" (made a code, sharing opened), "Sakrij", and
   the empty Troškovi filter, jar, Analiza and calendar day. Not checked: a
   really new household and the "joined" variant (would need a new
   household or a second account), the day theme, the empty Lists starters
   (the test household has lists).
   **Walk through a brand-new household ("Test #2", 18 December, OTA
   01a2885d)**, after he found the Money empty message under a page of
   zeros. Fixed: Money with nothing ever entered is one start card (frog,
   sentence, Prihod + Trošak) instead of zeros, jars and filters, and the
   floating buttons step aside; the month bar is an empty track, not full
   green, when there is nothing; an empty month says per filter what is
   missing. The first expense entered today did not tick its step (counted
   from the exact moment of joining, and an expense is stored at midnight of
   its day; `stepsSince`, tested). Once income and an expense are in, the
   month card returns and only a slim "Pozovi partnera" row with ✕ is left.
   "Danas" on Home no longer repeats the line under the greeting: it is a
   row that opens a new plan. Lists: what was typed before any list existed
   is put in the list made for it (it was dropped), and an item added just
   before a reload no longer vanishes until the next one (`itemMerge`,
   tested; only saves in flight survive a reload, so an offline-queued item
   cannot show twice, and a household switch mid-save drops it). The empty
   agenda points at "Nov plan"; an open empty list gets the frog; activity
   and notifications hide their filters while empty; Serbian titles in
   sentence case ("Dodaj trošak"). The income step's icon matches Money's
   (arrow down). Checked on the emulator in Test #2 end to end (income,
   guided expense, card ticks and steps aside, Money start card after
   deleting both, list made from the bar with its item); everything entered
   was deleted again. Not checked: the day theme.
8. **One empty state everywhere, and the mascot beyond Home** — drawn 19
   December 2026, waiting for his pick. He found the empty day in the
   calendar below the fold on his phone and unlike the Money start card, and
   asked for one component, better than the current one, visible without
   scrolling on every screen. Canvas row "Prazan ekran · …" / "Žaba · …":
   - Three directions for the component: **A · Lokvanj** (the frog on a lily
     pad in a lit patch of water, title, one line, at most one action;
     recommended), B · Proviruje (the frog peeks over the card's edge),
     C · Listić (receipt family: perforation, frog as a stamp).
   - A comes in three sizes and two states: full (a screen with nothing on it
     yet, its zero headers not drawn), compact (92 high, the rest of the
     screen exists), row (56, inside a card that already has a title), no
     results (search, filter) and not loaded (never the same as empty).
   - Rules: the title says the state and the line says what goes here; an
     action only when the screen does not already show it (when it is in the
     card, the floating button hides while empty); always in the first
     screen, where the first row would be; loading shows skeletons, failure
     shows "Nije učitano".
   - Calendar: the month stays open, so an empty day is said by the day card
     itself (sleeping frog, "Danas · miran dan · ni plana ni troška") with
     "Trošak" and "Plan" right under it; 86 high instead of 64 + 150.
   - All 15 empty places are drawn on "Prazan ekran · svuda".
   - The frog gets seven poses of one drawing — sit, wave, cheer, holding a
     list, asleep, magnifier, puzzled — changing only arms, eyes, mouth and
     one prop. Optimised: no pictures and no animation library (OTA, no new
     build); still on empty screens (no blink timers); a simplified frog
     under 48 px (about 40% fewer shapes); motion only once and only when
     something starts or ends (cheer hops once, wave waves twice), transform
     and opacity on the native driver, skipped when the phone has reduced
     motion on; a unique gradient id per frog (Android collides them).
   - Outside empty screens: waving on the welcome screen and the first-steps
     card, cheering in the first-expense message and when all three steps
     are done.
   - **His pick, 19 December 2026: A · Lokvanj for full empty screens; the
     small sizes take B's peek.** Compact cards and rows get the frog looking
     over the card's top edge — head above, hands resting on the edge, body
     "behind" the card — at the right end, over the action; text runs the full
     width. Compact: card 64 + frog 39 above = 103 (was 92); row: 50 + 29 = 79;
     the calendar's empty day card 64 + 26 = 90. One frog per screen: when a
     day has no plans and no expenses, only the first row gets it.
   - **A face per pose, and every pose moves** (he asked for both): calm sit
     (closed smile, blinks), happy wave (open grin, blush, arm waves twice,
     head tilts), delighted cheer (eyes ^ ^, laughing, hop, confetti), focused
     list (lids lowered, eyes down to the slip, tongue out while it ticks,
     then looks up), asleep (lids with lashes, mouth opening and closing with
     each breath, z's rising, head drooping), curious search (one eye wide,
     the other squinting, mouth "o", lens sweeping, eyes following), puzzled
     (inner lids lowered, wavy mouth, head rocking, eyes darting, a sweat
     drop sliding). The see-through brows that blurred into the background
     over closed eyes are gone: feeling is carried by lids, mouth and cheeks,
     and every line is a solid colour. In the app the motion runs the way the
     Home frog's does — parts in their own layers, transforms and opacity
     only, on the native driver — starts when the empty place appears,
     repeats calmly while it is on screen, stops when the screen is left or
     the app goes to the background, and stays still with reduced motion on.
     Cheering plays once per event. Canvas: "Žaba · sedam poza",
     "Prazan ekran · velika i male".
   - [x] **Built 19 December 2026** (OTA 01a28c8e), checked on the emulator in
     "Test #2" and "Test domacinstvo", night and day:
     - `PoseFrog` / `PeekFrog` (`components/pond/`): one clock per frog
       (`useFrogClock`), every moving part an interpolation of it on the
       native driver; the clock stops on blur, in the background and with
       reduced motion. Poses, faces and key frames live in `frogPoses.js`
       and are tested (13 tests), plus a render test of every pose in both
       themes (16).
     - `EmptyState`: full (Lokvanj), compact and row (peeking frog). Wired
       into Money (start card, month, search), Analysis, the jar, Lists and a
       single list (cheering when all is bought), the agenda, a calendar day,
       the day screen, notifications, the activity log, and "Nije učitano"
       (puzzled frog, design build only).
     - Calendar: the day card says the quiet day itself with the sleeping
       frog peeking over it; the old empty block under it is gone.
     - Home's "Danas" row has **no frog**: the scene frog is already on that
       screen, and one frog per screen is the rule.
     - Welcome screen and the first-steps card: waving frog on a pad. First
       expense: the message carries the cheering frog. When the last first
       step goes in, a one-time row "Sve je spremno" with the cheering frog
       replaces the card until the app is next opened.
     - Fixed while checking: the sleeping frog's z's were cut at the top of
       the water (the frog now draws past it); compact titles lose their
       full stop; the no-results line no longer suggests "the whole period",
       since search already covers every month.
     - Not checked: "Nije učitano" (needs a failed read), the welcome screen
       (needs signing out), the "Sve je spremno" row (needs a new household
       finishing its steps), and whether the motion is smooth on his phone.
   - **Follow-up, 21 December 2026 (OTA 01a29646).** He confirmed the day
     theme and the poses on his phone, and asked for two things:
     - The lily pad under the full-size frog stood still and its rings did
       not move. Now the pad rides the water with the frog on it (4.3 s bob)
       and three rings leave it one after another and fade (5.2 s), the way
       the pad on Home does. Its shadow stays put. Both run on the frog's
       clock rules: stopped on blur, in the background and with reduced
       motion. `PondPad` in `EmptyState.js`, `ringPhase` in `pondMotion.js`.
     - The toast's draining bar ran past the card's rounded corners. In the
       redesign the toast is now `ToastPond.js`: the bar sits inside the card
       and is cut by its corners; an icon in a tinted circle, semibold text,
       the action as a small pill and ✕ always at the right. It can be thrown
       off left, right or up (`swipeOutcome`), and its timer waits while a
       finger holds it.
     - **Moved to the top** of the screen, under the status bar — our call,
       he asked for a better place if there is one. At the bottom it covered
       Sačuvaj, the floating Trošak/Prihod and the Lists quick-add bar for up
       to five seconds, exactly when the next action is due; at the top it
       also never has to dodge the keyboard. The pending banner no longer
       lifts for it in the redesign. The real app keeps the old toast.
     - Checked on the emulator in Test #2 / Test domacinstvo: rings move,
       toast at the top, thrown right and pushed up. Not checked: the day
       theme of the new toast, and an undo toast.
9. **A name** to replace "Pond".
10. **The loading animation**, redesigned in the new look or removed — he
    asked on 19 December 2026 for this to come after everything above, with
    the name.
    - **Drawn 21 December 2026** (canvas rows "Učitavanje · …", below the
      empty-state row). Today a cold start of Pond shows three screens in
      three colours: the green Android splash (`app.config.js`), a blank navy
      `#0C447C` while the font loads (`App.js`), then the blue-and-rose "Duo"
      mark and name for about 2.6 s (`DuoSplash`). None of it is the pond.
      The small spinner (`DuoLoader`) re-renders through React every frame
      (`useClock` sets state per animation frame) exactly while the app is
      busiest.
    - Three directions: **A · Izron** (the frog surfaces onto its pad and
      waves, ~1.8 s), **B · Tri skoka** (the frog hops in over two small pads,
      ~2 s), **C · Kap i list** (a drop falls on still water, rings, a lily
      leaf with a notch opens — the app's mark — and the name, ~1.2 s).
      Recommended: C — shortest, becomes one mark used for the icon, the tab
      bar leaf and the loader, and the Android splash can show the same leaf
      on the same dark green so there is no colour jump. The frog already
      greets on Home and the welcome screen.
    - The small loader becomes that leaf turning (native driver), 64 / 18 /
      16 px; skeletons for screens stay as they are. The font and intro
      deadlines (2.5 s, 6 s) stay in every direction.
    - The name in the drafts is still "Duo Tracker"; item 9 replaces it.
    - **21 December, his answer:** the leaf loader is approved; A and B are
      rejected ("užas"); C is the direction but must be far more finished and
      realistic — moving water, the night mirrored in it, a lily pad of a
      different quality. **C, second version** drawn the same day (boards
      "Učitavanje · C · …"): a night sky with twinkling stars, a moon with
      halo, craters and thin drifting cloud; far hills and a pine shore;
      mist over the water. The water mirrors all of it — shore, moon and the
      name — and the reflection wobbles; a moon glade of flickering streaks,
      faint crests drifting, denser toward the horizon. The drop accelerates
      and stretches while its reflection rises to meet it; a crown of nine
      droplets, a jet and a falling bead; six perspective rings, lit edge and
      dark edge. The pad surfaces dark and wet, opens with a turn and a small
      overshoot, then bobs; a second pad follows. Reeds sway at the edges,
      a few fireflies. Drop to name ≈ 2 s in the app.
    - How it would be built (board "lokvanj i slojevi"): SVG layers moved by
      the native driver only; the wobbling reflection, done on the canvas by
      a browser filter that react-native-svg lacks, becomes thin horizontal
      strips of the reflection sliding at their own pace. The Android still
      image before the app becomes the scene's first frame — the one part
      that needs a new APK; the rest goes by OTA.
    - **Built 21 December 2026 (OTA 01a29675).** `src/components/intro/`:
      `pondIntroScene.js` (geometry and timeline, pure and tested) and
      `PondIntro.js`. One story clock (3.4 s) plus two loops, all on the
      native driver; dots and streaks are plain Views, SVG only for
      gradients and curves (each SVG is a bitmap on Android). The reflection
      is 18 strips of the mirrored shore plus 8 for the name, each sliding on
      its own phase. In `App.js` (design only) the pond plays **on top of
      the app, which loads underneath**, and fades out at 2.45 s into a
      ready screen; status bar stays light while it shows; the 6 s ceiling
      still applies. Motion turned off: the finished scene, 0.9 s, then the
      app. `LeafLoader` replaces the duo spinner everywhere in Pond through
      `DuoLoader`; the real app keeps the old one.
      Checked on the emulator: drop, splash, rings, both pads, name and its
      reflection, the fade into Home. Not checked: motion turned off, the
      loader in its real places (retry, list actions), and smoothness on a
      phone. Before the scene, Android still shows the flat #07382F for the
      time it takes to load the app (about 2 s on the emulator); making that
      the pond's first frame needs a new APK.

On him, not design: the Google Play account (25 USD), 12 testers, GitHub
Pages for the privacy policy.

Still to be confirmed on his phone: the plan form by day, its "Drugo…"
reminder picker, and the "Još N" kinds sheet.

## Done

- [x] **The pond scene** as a component, so every screen that wants it gets the
      same water: `PondScene`, with its gradient ids made unique per instance
      because they are global in react-native-svg on Android and two scenes on
      screen at once would steal each other's fills.
- [x] **Palette and scales.** Pond in light and night beside the old themes,
      spacing on a grid of four, radii, type scale, motion durations. Outfit
      for what is noticed, IBM Plex Sans for what is read, both loaded.
- [x] **The tab bar.** Water across the full width fading up into the screen,
      two wave layers at different speeds, the bar's edge dipping into a bay
      under a lily pad, rings from the leaf at rest, a wake left behind on
      crossing, the leaf leaning into the direction it travels. Icons redrawn,
      money as a wallet.
- [x] **Four tabs: Home · Calendar · Money · Lists.** Reached without deleting
      anything — see below for what moved where.
- [x] **The horizon.** `PondHorizon`: the strip of pond that fits behind the
      header of a screen that carries figures. Sky, the sun or the moon low
      over the water, one wave, then the blend into the page. One wave and not
      three because movement that is noticed competes with the amounts under
      it. Its four numbers live in `geometry.js` with tests: a header sits
      across the top of the strip, the status bar inside it is 24 points on
      one phone and 48 on another, and the bell and the gear are at the right
      end — so the sun has about four points of room to spare, and nobody
      would ever find that by reading the file.
- [x] **Light ink on the water.** The pond is dark in both themes, so a title
      over it does not come from the palette: `ON_WATER` is one colour in both,
      and it is also the Pond background, so the title and the page under it
      are the same stuff. The status bar follows, tied to focus and restoring
      the theme's own style on the way out — which also fixed Home, where dark
      status icons had been sitting on the darkest thing in the app.

## The shape it ends in

**Four tabs: Home · Calendar · Money · Lists.** There were six, because Home
was added without anything being taken away. That was not only untidy: at 390
points across, six tabs leave 63 each, and a word like "Podešavanja" does not
fit in 63. Four leave 97.

Neither of the two that went was a deletion.

**Statistics is the Analysis face of Money.** It was never badly drawn — it
simply had no question of its own to answer, and the answer to "how has it
been" belongs beside "where do we stand". Two tabs apart meant one was opened
daily and the other almost never. Money now carries a *Sada / Analiza* switch
on the horizon, and each face is still a whole screen: both render `embedded`,
which means they draw their body and let the title, the eye and the gear
belong to Money.

**Settings is a gear in the header**, beside the bell, because it is opened
about once a month and was taking the same room as the tab opened every day.
The route moved to the outer stack, next to Notifications, so the gear reaches
it from inside any tab. Home got the bell and the gear too — it draws its own
header, since the greeting is its title, and without them the first tab in the
app would have been the only one with no way to reach either.

Doing this before the remaining screens was the point. Settings in the header
changes the shared header every screen uses, and folding Statistics in changes
what the Money screen *is* — drawing Money first and folding afterwards would
have meant drawing it twice.

## Next, in this order

- [x] **A second step at sign-in** (28 December 2026). Drawn on the canvas in
      the row "Prijava u dva koraka", live with update `01a2bb22`; he confirmed
      it works, with Google Authenticator. The rules he approved:
      - off until somebody turns it on, for their own account only, in Settings
        under "Prijavljeni uređaji". It takes the password, then the first six
        digits from an app for codes;
      - the digits are asked for at a new sign-in and after a forgotten
        password. A phone that is signed in stays signed in;
      - ten backup codes, each good once. They can be saved as
        `pond-keep-rezervni-kodovi.txt` (his idea), under any name, or sent to
        oneself, because a file on the phone is lost together with the phone;
      - with neither phone nor codes it can be turned off with a code by mail,
        after three days in which every signed-in phone and the mailbox say so
        and one tap keeps it on;
      - new codes, and turning it off, take the password and a code.
      On the page that connects the app for codes, the button that opens it
      comes first, because a phone cannot scan its own screen. "Prikaži QR kod"
      is for codes kept on another phone and waits to be asked for; it is seen
      only while turning on, not once it is on.
- [x] **An account and its password** (28 December 2026). Drawn on the canvas
      in the row "Nalog i lozinka", live on both phones with update
      `01a2ba62`; he confirmed it works there, and that the mail arrives from
      "Pond Keep". The rules he approved:
      - signing up mails a six-digit code first, and the account is made once
        the code is typed in. The sixth digit sends it;
      - an address that already has an account is told so only in the mail,
        never on the screen. Signing in and a forgotten password say the same
        whether or not there is an account;
      - a new password has at least 12 characters and is not on a list of
        leaked ones. No obligatory digits or symbols, and the passwords people
        have now stay valid. One line under the field counts what is missing,
        the same at sign-up, forgotten password and Settings;
      - every sign-in with a password and every changed password is mailed to
        the account, and a new member to the owner of the household. The mails
        have no links and ask for nothing to be tapped, so a false one stands
        out.
      The mails are in the language chosen in Settings. Differs from the
      drawing: in Settings an error keeps the box all the app's forms have.
      Left for later: passkeys, which need a new installer.
- [x] **Signed-in devices** (27 December 2026). Drawn on the canvas in the row
      "Prijavljeni uređaji", live on both phones with update `01a2b4ed`; he
      confirmed it works there. The rules he approved:
      - Settings, under the password, lists the devices the account is signed
        in on. One of them, or all the others, can be signed out from there;
      - everybody sees only their own devices, never the partner's;
      - a device that is not used for 30 days has to sign in again;
      - a new password signs out every other device, as before;
      - bad reception never signs anybody out. Only the server saying that the
        sign-in is over does, and the sign-in screen then gives the reason
        with the address filled in.
      A device is named as in the phone's own settings, or by its model.
      Signing out without a connection does not reach the server, so that
      device stays on the list until it is ended from another one or its 30
      days run out. How it works is in `ARCHITECTURE.md`.
- [x] **Every field has a limit, and a refusal says why** (25 December 2026).
      Live on both phones with update `01a2ab4f`; he confirmed it works there.
      No new screens, so nothing on the canvas. The rules he approved:
      - an amount is above zero, at most 9,999,999,999.99, two decimals; the
        price of a list item may also be zero or empty;
      - money is dated 2000 to 2100, plans and reminders 1900 to 2100;
      - title 200 characters, description 500, note 2000, link 2000 and only an
        ordinary web address;
      - fields the server does not know are ignored, not refused, so an entry
        waiting on a phone with another version still gets in.
      The limits live in `backend/src/utils/fields.js` and
      `mobile/src/utils/refused.js`; a test compares the two. Of a pasted
      sentence the link field keeps the address, and a long product code in
      quick add stays in the name. Loading history in pages is left for before
      the Play Store.
- [x] **Joining a household, and its members** (25 December 2026). Drawn on
      the canvas in the row "Ulazak u domaćinstvo i članovi", live on both
      phones with update `01a2aae5`; he confirmed it works there. The rules he
      approved:
      - a code has ten characters, lasts 24 hours and lets in one person. It is
        shown only on the phone that made it, until the app is closed; after
        that one can only make a new one or cancel it;
      - whoever enters a code waits until a member approves, and sees nothing
        of the household until then, not even its name. Any member invites and
        approves; the request shows on Home, in the bell and on the household
        screen;
      - the owner is whoever made the household. Only the owner removes a
        member (typing the household's name) or hands ownership over; nobody
        removes the owner. When the owner leaves, the longest-standing member
        becomes it. What a removed person entered stays;
      - a removed member's app moves to another household of theirs and says
        what happened; the others are notified;
      - after five wrong passwords or codes there is a pause of a minute, then
        longer, fifteen at most, never a lock.
      In `HouseholdPondScreen.js`, `utils/household.js` and
      `api/membershipLost.js`. Shipped with it: a wrong current password was
      reported as "Lozinka promenjena"; now it says it is wrong.
      Not checked: the notification of a request arriving on a real phone,
      which takes a second account that enters a code.

- [x] **What has not reached the server** (24 December 2026). Drawn on the
      canvas in the row "Unosi bez interneta", built as drawn, live on both
      phones with update `01a2a903`; he checked it there himself. In
      `components/unsent/` and `screens/UnsentScreen.js`:
      - a strip above the tab bar, in the layout rather than over it, on the
        four tab screens and not on forms: green when entries wait, red when
        one was not saved, amber when the app does not know its household.
        Tapping it opens **Neposlato**. It replaced `PendingBanner`;
      - Neposlato says what was not saved and why, what waits, and for which
        household. Discarding asks once more;
      - signing out asks only when something is unsent: send first, stay, or
        delete, which is last, red, and counts. Nothing stays after it;
      - an entry left by the version before this one asks for its household.
      On Money and in a jar's history what waits is listed ("čeka vezu",
      "izmena čeka vezu", "brisanje čeka vezu") and is in no sum until the
      server has it. Under it: an entry belongs to the account and household it
      was made in, waits up to seven days, and carries a key so the server does
      not save it twice; only records wait, anything about the account needs a
      connection. The rules are in `.claude/skills/offline-write/SKILL.md`.
      Still open: a plan made or deleted offline is not marked on the calendar,
      only on the strip.

- [x] **The plan form, redesigned** (11 December 2026). He chose B, the
      calendar leaf. `components/plan/CalendarLeaf.js`: the month on a band,
      the day large, the weekday and "danas / sutra / za N dana" under it;
      arrows step a day, the leaf opens the picker. A paper card holds the
      title, the time (Ceo dan · Ujutru 09:00 · Uveče 19:00 · Vreme…) and the
      reminder (Bez · Kad počne · Sat ranije · Dan ranije · Drugo…), with the
      exact ringing time written under it; a preset follows the plan's day and
      time when they change (`utils/planForm.js`, tested). An all-day plan
      counts as starting at 09:00 for reminders. Kinds wear an icon and colour
      like expense categories: up to five in a row, else four and "Još N"
      opening the category sheet; "Plan" draws a calendar, "Podsetnik" a bell.
      Gated by IS_DESIGN: the real app keeps the old form. Update
      `01a2642e`, checked on the emulator at night in Test domacinstvo: a plan
      for tomorrow at 19:00 ringing an hour before saved, reopened with every
      choice lit, then deleted. Not checked: the day theme, the "Drugo…"
      picker, the kinds sheet (the test household has four kinds).

- [x] **Add a plan without the calendar** (11 December 2026). He chose A
      and the agenda button. Home has "+ Trošak" (wider, filled) and "Plan"
      (outlined) side by side; the agenda list has a "Nov plan" button bottom
      right, hidden while a plan is being dragged. Both open the plan form on
      today. The form's date pill now opens a day picker (also when editing),
      and a reminder not yet switched on follows the new day. EventForm is
      registered in Home's stack too. Update `01a26417`, checked on the
      emulator in Test domacinstvo: a plan added from Home for 15 December
      landed on the 15th, then deleted. B and C stay on the canvas, unchosen.

- [x] **Home month card: you and the household** (11 December 2026). He
      chose B and asked for the other person under you: the household total
      as before, the bar split by person in each one's colour, then a line
      for whoever is looking ("Ti"), a line for each other member in join
      order, and "Ostaje vam". "Yours" is what you entered, personal and
      shared, as "Moje" in Analiza (`utils/monthByPerson.js`, tested). A
      household of one keeps the old card — a lone "Ti" line would only
      repeat the total; he confirmed keeping it that way. Update `01a263e4`, checked on the
      emulator in "Vladimir & Tijana" by reading only; the sums add up.

- [~] **Home.** The pond across the top with sun or moon, two overlapping
      ranges behind a far bank, reeds leaning on the wind in the shallows at
      either edge, three layers of water, three different lily pads each
      sending out rings, and the light broken into glints; the
      month in one figure against income with a bar and what is left; today's
      plans and a line for tomorrow; one button to add an expense.

      Its own header, because the greeting is the title and is too big to sit
      in a row of controls: which household you are in on the left, and on the
      right the bell and your own face. The greeting goes under it.

      Still open on it: the scene does not yet know the hour of day on its own
      (it follows the theme).
- [~] **Money.** The horizon is on it, day and night, with the switch between
      its two faces sitting on the water. The **Sada** face is now drawn in the
      new system: one figure — what is left this month — with a bar under it
      showing how much of what came in has gone out, and the working below that
      in quiet metrics. It is deliberately the same shape as Home, because the
      two screens answer halves of one question and ought to look like they
      know that.

      The transactions list under it is done too: one card per day rather than
      a column of separately floating rows, because a column of slabs reads as
      a list of unrelated things while a day is one thing with entries in it.
      Search, the kind filter and the category chips all sit on the tokens now
      and every one of them clears 48 points.

      Still open on it: the **Analiza** face.
- [~] **Calendar.** The day panel is rebuilt. Three decisions, all his, taken
      on 4 October 2026 and all for the stranger on the Play Store rather than
      for the two people using it now:

      **The month folds to a week.** The grid took half the screen whether you
      were reading the month or reading one day, and it is one day almost every
      time. The handle under it folds it to the chosen day's week and opens it
      again. Choosing a day no longer folds it (changed 11 December, below).

      **The day shows three entries and says how many more.** It used to hold a
      scrolling box, which showed two of six — and a box that scrolls inside a
      screen that scrolls is a fight between two gestures the finger cannot
      see.

      **The date row looks like a button**, which it already was. That was the
      real fault behind "it needs a precise tap on a small arrow": the whole row
      opened the day and always had, but nothing said so, so nobody pressed it
      except on the arrow. A control that works and does not look like one is a
      control nobody uses — which is also why the fold is a handle you can see
      and not a swipe you have to guess at.

      Fixed on the way past: the grid started the week on Sunday, which is
      wrong for both languages the app speaks and would have left the week row
      disagreeing with the month above it.

      The horizon is on it now, and the whole screen is on the tokens — the
      grid's own type included, because the library draws that grid and will
      use the system font unless it is handed ours. The one screen made of
      numbers was the last place that could afford to be in a different face.

      The view switch is the same control Money wears: same place, same veil,
      same two halves. Its icons went. Two switches one tab apart, one with
      icons and one without, read as two controls rather than one idea, and
      Kalendar and Lista are two short words that carry it alone.

      **Found while drawing it on the canvas:** with the month open and a day
      chosen — which is the state you land on — the grid, the handle, the
      legend and the day below them come to more than an 844pt phone has, and
      the bottom of the day was simply being cut off. The screen has one scroll
      now. That is not the nested scroll taken out of the day panel: that was a
      box scrolling inside a screen that scrolled, two gestures in one place
      and no way for the finger to tell which it had hold of. This is the
      screen scrolling, and nothing scrolls inside it.

      **The chosen day was a square**, which he caught. It is drawn twice —
      by the library when the month is open, by WeekRow when it is folded —
      and the two did not agree: the grid uses 32 across with a radius of 16,
      the week row used 34 with a radius of 999. Every other round thing in
      this app is drawn at exactly half its own width, and an oversized radius
      is not reliably clamped on Android under Fabric, so the single outlier
      was the single marker that came out square. Both now take their size and
      radius from the same pair of numbers, and a test reads the library's own
      stylesheet so a version bump that moves them fails rather than drifts.
- [x] **Lists.** The horizon is on it and the whole screen is on the tokens.

      It is the third screen to wear the switch, in the same place, on the
      same water, and its icons went for the reason the calendar's went: a
      control that differs from tab to tab reads as a different control
      rather than the same one again.

      The folder card keeps its height. Everything else moved onto the scale,
      but 84 and the 10 under it stay plain numbers, because the drag
      hit-test measures against the two of them added together and a card
      whose height the arithmetic does not know about drops into the wrong
      slot. They are changed together or not at all, and the code says so.

      The three dots were a 19pt glyph with twelve points of padding around
      it. They are the discoverable way into a folder's actions — the long
      press does the same thing and nobody finds it — so they carry a 48
      target now, as do the drag handle, the folder-name field and the two
      filter chips.
- [~] **Day and night crossing.** Built, in both directions and over 1.4
      seconds. The sun leaves on one side while the moon rises on the other
      into the place it left; the reflection dims while nothing is above it;
      and **every colour in the app travels with them**, because the palette is
      blended rather than swapped — see `theme/mix.js`, which is where the
      arithmetic lives and is tested. The sun and moon in the header are not an
      imitation of it: they read the same value the sky does, so the two cannot
      drift apart.

      Position is animated natively and colour is stepped 24 times across the
      crossing, which is the one number worth knowing here: every screen's
      StyleSheet is rebuilt from the palette, and rebuilding it once a frame is
      work nobody sees and everybody feels.

      The canvas board **"Prelaz dan u noć"** holds it as four moments, since a
      board cannot hold the movement itself.

      What is left: making it automatic by the real sunrise and sunset, with
      Light / Dark / Automatic in settings, because automation that cannot be
      switched off is imposition. Also still to do — the glints should change
      length as well as colour: gold and long by day, silver and short by
      night.
- [x] **The profile, and where the controls live.** Taken on 4 October 2026,
      and his decision both times. The problem he put his finger on: the theme
      switch was only on Home, the privacy eye was only on every screen except
      Home, and the header was collecting one more button per screen with no
      rule saying which.

      **The gear became you.** Same corner, same one tap, same destination —
      what changed is what it says. A gear says "options"; a face says "you",
      and the screen behind it now opens with your name, your email and your
      household before it gets to any switch. It is deliberately **not** a
      drawer: a panel behind an icon is a layer of navigation nothing on the
      screen admits to, and this app has already been caught twice shipping
      controls that worked and did not look like it.

      **The theme moved into settings, and the control is a piece of pond.**
      His worry was right — the crossing took a long time to build, and behind
      a dry screen nobody would ever see it play. So the theme row *is* 104
      points of horizon: same sky, same sun, one wave, with Dan and Noć
      standing on the water. This is the one pushed screen with water on it,
      and the exception does not break the rule that pushed screens stay dry,
      because the water here is not wallpaper — it is a preview of the thing
      being chosen.

      **On a tab root the household takes the title's place.** The tab bar
      already says which screen you are on, in colour, at the bottom of it;
      nothing else said whose figures these were. On a pushed screen the title
      comes back, because there the tab bar has stopped answering. That also
      settled the crowding: chip, title, eye, bell and face in one 390pt row
      was one thing too many.

      Gone with it: `SettingsGear.js` and `pond/DayNightToggle.js`.

      Still open: Automatski, which needs the real sunrise and sunset, and the
      privacy eye — it is still absent from Home, which is the last header
      inconsistency left.
- [x] **Analysis.** It opens with the answer now. One figure for the period
      and one plain sentence — "12% less than last month" — which is the
      comparison every chart on it was being read for and the only one it
      never made. It costs one extra request for the period before this one,
      in a try of its own, because a headline without the comparison is still
      a headline and failing to reach last month must not blank out this one.

      **Three rings went.** `DonutChart` drew a 150pt ring and then printed a
      full legend under it with every name and every amount — the legend was
      already doing the work, and past about six categories the slices were
      too thin to read anyway, so the eye went to the legend regardless. A
      ranked list with the share drawn behind each row says the same thing in
      less space, reads top to bottom in the order that matters, and works
      with three categories or fifteen. Personal against together is two
      numbers, so it is one divided bar rather than a second ring. The file is
      deleted; the day-detail screen uses the same list.

      **The day chart was lying by omission.** `.slice(-10)` on the days that
      HAD an entry: the heading said September while the chart showed a tenth
      of it, and because it was keyed on days with entries rather than days,
      two neighbouring bars could be one day apart or nine — an axis that
      looked like time without being it. It plots every day of the period now,
      the empty ones included, stacked by who spent it, sorted by name so the
      colours stay in the same order and the eye can follow one band across
      the month. Tapping a day still opens the day, which already answers what
      it went on.

      It grows out of the baseline under one clip rectangle rather than each
      bar animating its own height: a month of stacked bars is sixty-odd
      rects, and sixty JS-driven interpolations a frame is the kind of work
      nobody sees and everybody feels.

      **And it no longer repeats itself once per currency**, which was what
      made it three screens long instead of one. The currency this household
      spends in leads; the rest wait behind a pill in the row that already
      says how wide you are looking. Period length and currency share that
      row, because both are "how wide am I looking" and each was taking one
      of its own.

      **Three things he found after the first version shipped**, all mine:

      The chart drew nothing at all. The bars were wrapped in a clip rectangle
      that was meant to wipe upward, and an Animated value inside a `<ClipPath>`
      is resolved once and never updated — so the clip stayed at the zero
      height it started at and took every bar with it. Nothing animates now. A
      chart that appears is worth more than a chart that grows, and this is the
      second time an SVG attribute has quietly refused to animate in this
      project.

      The day numbers along the bottom were being laid out as views, one per
      column, and a column is nine points wide across a month — so "11" wrapped
      onto two lines and came out as a 1 above a 1. They are drawn into the SVG
      now, which does not wrap, and the heading carries the month so the
      numbers read as days of it. The caption says they can be touched, and the
      whole plot is one target that snaps to the nearest column, because a nine
      point column is not something a thumb can hit.

      The "more detail" handle was reported as broken. Whether it failed or
      simply revealed its content below the fold does not much matter: those
      are the same thing to the person holding the phone. It is gone, and both
      breakdowns stand on their own.

## Getting the app onto the phone

- [x] **The app had no code for applying an update.** No check, no fetch, no
      reload — `updates` in app.json was a URL and nothing else. Expo's default
      is then to launch the bundle it already has and download the new one
      behind it, applied on the NEXT cold start. So every session ran one
      publish behind, and a phone that was backgrounded rather than closed
      could sit several behind indefinitely.

      This is worse than an ordinary bug, because it hides every other one:
      days of "I see no improvement" were spent on changes that were never
      being run, and nothing shipped could be judged. It should have been the
      first thing checked the first time he said a fix had not landed.

      `useAppUpdates` now checks on launch and on return to the foreground.
      The design build applies it at once — being the newest thing is the only
      reason that build exists. The real app fetches and lets the next launch
      apply it, because reloading under somebody halfway through typing an
      expense is not a kindness. Settings has a button that forces the check
      and says which of the three answers it got, beside the bundle id that
      was already there.

## Speed

- [x] **Analysis showed one question's figures under another's heading.** His
      report: switching between Troškovi, Prihodi and Štednja sometimes said
      there was nothing this month, sometimes showed the wrong numbers, and
      put itself right several seconds later.

      The screen draws four things at once — a headline, a breakdown, a chart
      and a comparison — and all four belong to one question: which data type,
      over which period, how far back. That question was being asked by four
      controls and answered into four loose pieces of state with nothing tying
      them to it, so switching left the previous answer standing until the new
      request came back, and the screen cheerfully built its sections out of
      it. Data that cannot say which question it answers will eventually be
      shown under the wrong one.

      **It was not fixed by that alone, and the rest is worth writing down.**
      Keying the data stopped the wrong figures appearing, but three more
      faults were doing the rest of the damage:

      The screen was not considered loaded until **both** requests had landed
      — the period's figures and the previous period's one number for the
      comparison — and they ran one after the other. The chart and the empty
      message waited on a request neither of them uses, which on a slow
      connection is two round trips of staring at nothing. They go out
      together now and nothing waits on the comparison, which is seeded from
      the cache besides, so it stops arriving a beat late and reading as the
      figure correcting itself.

      The empty message said **"no expenses logged yet this month"** whichever
      of the three cards you were on, and said "this month" while you were
      looking at a year. Three messages now, none of them naming a period it
      cannot see.

      And the day chart **silently dropped every day with a negative total** —
      it took a maximum with a floor of zero and skipped the rest. Expenses
      are never negative so it looked right for a year; savings has
      withdrawals, so a month where more came out than went in drew an empty
      chart with the days money left simply missing. Zero has its own line
      now, bars go both ways from it, and a day where one person paid in while
      the other took out shows both. `chartScale.js` holds the arithmetic and
      has the test; verified by putting the old floor back and watching it
      fail.

      Everything carries the query key, the screen draws nothing it cannot
      attribute, and a response that comes back for a question nobody is
      asking any more is dropped — which also fixes the quieter half of it:
      three taps start three requests and they can return in any order, so
      without that the slowest one won. The person filter resets with the data
      type too; a name that appears in the expenses may have no savings at
      all, and carrying it across reads as an empty month rather than as a
      filter still being on.

It was not one screen. Every read in the app went to the network first, and the
disk cache underneath was only ever reached for when a request failed — it was
an offline fallback wearing the word cache. So walking from Money to Analysis
and back paid a full round trip each way, with a skeleton over it, for figures
that had not changed in ten seconds. Nineteen files read through that one
function, which is also why the fix is in that one function.

- [x] **An answer the app already has is not worth asking for.** `memoryCache`
      holds the last answer for forty-five seconds and `cachedGet` hands it
      straight back — no request, no skeleton, no wait. Anything that writes
      drops the whole cache rather than working out which entries it touched,
      because that bookkeeping is what goes wrong six months later; it costs
      one round trip on the next screen and cannot be wrong. Signing out drops
      it first and outside the try, since leaving one account's figures in
      memory for the next person is the one outcome that must not be possible.
- [x] **The first frame starts from what is known.** Money renders one face at
      a time, so every switch between Sada and Analiza rebuilt Analysis from
      nothing. It seeds its state from the cache now, so the first render is
      already the answer and the refresh behind it is silent.
- [x] **The token stopped going to disk on every request.** Each call read it
      out of AsyncStorage first — a bridge round trip to SQLite, four times
      over for a screen making four calls, for a string that changes twice in
      the life of an install. It lives in memory and the sign-in path keeps it
      in step.
- [x] **The content fade went from 300ms to 150.** It is native-driven and
      cheap, but it was delaying the answer by a third of a second on every
      filter tap, and the complaint was that the app felt slow.

      Still open: the first visit to a screen in a session is still one round
      trip, because serving the disk copy first would mean showing figures that
      might be a day old without saying so. That wants stale-then-update, where
      the screen renders the old answer immediately and swaps when the new one
      lands — worth doing, and worth doing deliberately rather than as part of
      this. **Done for the money half on 9 December** — see "Money went blank"
      below; the other screens still pay the round trip.

## Then the screens behind the tabs

The redesign has reached the tab roots and almost nothing else. There are **24
screens**; two are drawn in the new system and the shared header touches the
rest without changing what is under it. Opening anything from a tab still steps
back a year.

They are grouped by the tab they hang off, because that is how they are
reached and how they should be judged — a day opened from the calendar has to
feel like the calendar, not like a different app.

- [~] **The forms, as ONE job.** The pattern is built and four screens wear
      it. What was wrong was never any one form — it was that each had been
      drawn on its own: a label at 14 here and 12 there, an error under the
      field on one screen and at the foot of another, and a save button that
      was the last item in the scroll, so a long form made you scroll past
      everything you had just filled in to reach it while a short one left it
      marooned in the middle of an empty screen.

      The vocabulary now lives in `components/form` and is decided once:

      - **`FormScreen`** — what scrolls scrolls, and the bar at the bottom
        does not. It carries both answers to the question the form asked:
        save, and the way out. Leaving used to be the back arrow, which is a
        navigation gesture, not an answer.
      - **`AmountField`** — the figure the screen exists for, at the size it
        deserves, with the currency beside it instead of in a row and a set of
        pills of its own. It was in the same 16pt box as the optional note.
      - **`ChipGroup`** for a list that grows, **`SegmentGroup`** for a set
        that does not, **`DateField`** for a row that opens the picker and
        looks like it opens something, **`TextField`** for everything else —
        and the eye for a password lives in it, so the screen that asks you to
        type one twice can finally show you what you typed.
      - **`Field`** underneath all of them: label, control, and the error
        under the field it belongs to. An error you have to scroll to find is
        an error you argue with.
      - **`useFormSubmit`** — saving, and its three endings. The middle one is
        the one that gets forgotten: a write that got no response is already
        in the offline queue and IS going to be sent, so reporting a failure
        would be a lie and sending the person back to a form they have already
        filled in would be worse.

      Wearing it: **an expense, an income entry, a savings entry, the plan, a
      list item, and changing your password.** Six screens, 1308 lines down to
      997, with the pattern itself in one place — which is the point, because
      the plan and a list item both needed a switch row and a reminder and
      both got them from the same two files.

      Still on their own: **a category, the household, and signing in and
      registering.** Those are a different shape — a list with a row for
      adding to it, rather than a screen you push into and fill — and they are
      worth drawing as that rather than forced into this one.

      Caught on the way past: `savings.direction` and the singular labels for
      the password eye existed in one language and not the other. The
      translations test already guarded that and said so — it checks that every
      key the app asks for is defined in **both** languages, with matching
      placeholders and no blanks.
- [~] **From Calendar**: the day itself, the day's spending breakdown, and the
      agenda list. Built on 8 December 2026, on the canvas as the row **"Iza
      kalendara"**; waiting to be seen on his phone.

      **The calm header came first**, because every screen below wears it:
      in the design build, a screen that is not on the water now has the page
      colour behind its title, no line under it, the title in Outfit and a
      back arrow that is a whole 48 rather than a 24pt glyph with padding —
      as the canvas already drew it on "Add expense". It is in `Screen.js`
      and gated on `IS_DESIGN`, so the forms got it too, and the app in daily
      use keeps its white bar.

      **The day** answers two questions in the order they are asked: what
      went out, and what is on. The money is one figure — the shape Home and
      Money already wear, the same question at three widths — with personal
      and together as quiet metrics under it, and the whole card opens the
      breakdown and says so in its last row. The plans are one card with the
      entries in it, as the transactions list draws a day. Adding an expense
      or a plan sits in a bar that does not scroll: a day with eight plans
      used to put the add button below all eight.

      **Where it went** opened on three equal boxes — total, personal,
      together — which put three figures of one size side by side and left
      the eye to decide which the screen was about. The total is the figure
      now; the other two are a switch under it that narrows everything below
      and still shows what each half holds. A household of one never sees the
      switch, which it never could have used. Deleting an expense that got no
      response says it will go out, because it is in the offline queue,
      rather than failing silently.

      **The list face** takes the transactions list's segment instead of
      three loose chips, and its drag handle gets the full 48. Its rows keep
      62 and the 8 under them as plain numbers, for the reason the folder card
      keeps 84: the drag arithmetic measures against the two added together.

      **Two faults fixed on the way past.** The list swallowed a failed read
      and then said "nothing planned yet"; the day showed "nothing planned"
      under a failed read too. Failure now comes before empty, with a retry.
      The day and its breakdown also say when they are showing the last good
      copy rather than live figures.
- [x] **From Money**: savings, and the transactions list that sits under the
      figures. Three directions drawn 12 December 2026, row "Novac — štednja i
      transakcije, tri pravca" at the bottom of the canvas, waiting for his
      choice:
      - **A · one feed** — one month card (left, bar, three figures), a
        "savings total" strip, then the list at once; savings movements join
        the list as a third kind. The savings screen: total, a row per person,
        Uplati / Podigni, the same list.
      - **B · jars** — three jars (Vladimir, Tijana, together) on Money; a jar
        opens with Uplati / Podigni that prefill the person and the direction.
      - **C · statement** — compact one-line rows with a date column and a
        "balance after the day" line; savings as a six-month chart.
      Common to all: a virtualised list instead of "show more", search as a
      button rather than a standing field, the person as an initial instead of
      a coloured edge, category icons as on the expense form.
      Recommended: A, with B's prefilled Uplati / Podigni per person.
      12 December: he liked A and B both and asked for the sweet spot. Drawn
      as row "Novac — A + kasice (spoj A i B)" at the bottom of the canvas,
      four boards with numbered taps, waiting for his yes:
      - **Money**: A's month card and list, with B's three jars as one compact
        row instead of the "savings total" strip (a drawn jar per person,
        filled to its share, amount and this month's change). A jar opens it.
      - **Jar**: B's jar screen, with a Vladimir / Tijana / Zajedno switch at
        the top so another jar is one tap away, Uplati / Podigni, history.
      - **Deposit**: Uplati opens a sheet over the jar, not a full form. The
        jar and the direction are already set and the keyboard is up, so only
        the amount is typed; "kao prošli put" fills the last amount. Promeni
        picks another jar, Uplata / Podizanje flips the direction.
      - **After**: the balance and the jar rise at once, the new row is on top,
        and a toast offers Vrati.
      Cost against A: about one and a half transactions above the Dodaj button
      instead of two, because the jar row is taller than A's strip.
      **Chosen and built 12 December** (OTA 01a2683d), behind IS_DESIGN:
      `MoneyFeedScreen` is Money's "now" face, `JarScreen` is route `Jar`,
      `components/money/` holds the jar drawing, the jar row, the list row and
      `JarSheet`; the figures come from `utils/jars.js` and `utils/moneyFeed.js`
      (both tested). The list is a SectionList, drawn as it is scrolled to.
      Where it differs from the drawing, his to overrule:
      - the bottom has "+ Trošak" and "Prihod", as on Home, not one "Dodaj":
        otherwise income had nowhere to be entered;
      - the month card keeps "raspoloživo ukupno" as one line, which is what
        the "Ukupno stanje" card said;
      - a jar is named for its person ("Tijana"), not "Tijanina kasica":
        names do not decline reliably;
      - round quick amounts (1.000 / 5.000 / 10.000) beside "kao prošli put";
      - tapping a savings row opens the same sheet to change it; long press
        deletes, as everywhere else;
      - alone in a household there is your jar only; the shared one appears
        once something is in it.
      Verified on the emulator in Test domacinstvo, night: deposit, withdrawal,
      "kao prošli put", Vrati, editing, deleting, the Štednja filter, search;
      the three-jar switcher looked at in the real household without entering
      anything. Not verified: the day theme, the date picker in the sheet,
      another currency. Small and left: the Vrati toast after a deposit shows
      the toast's bin icon.
      The old FinancesScreen and SavingsScreen stay for the real app.
      **Follow-up, 13 December, proposals on the canvas (row "Novac — kasice
      koje se vide kao dugme…"), nothing built yet.** He found three faults:
      - nothing says a jar can be tapped. A: each jar a tinted tile with a ›
        by the name and a round ＋ that deposits straight away, plus a
        one-time hint; B: rows with a chevron (clearest, ~55 px taller);
        C: today's row with an outlined capsule and › per jar. Mine: A.
      - expenses in red? Bank apps (Revolut, Monzo, N26, Wise) keep spending
        neutral and colour only income; budget apps (Spendee, Wallet, Money
        Manager) colour spending red. Pure red #EF4444 on the night card is
        4.4:1, under the 4.5:1 text minimum, and a list that is mostly
        spending turns into a wall of alarm that can no longer mean "over".
        Mine: a soft coral (#E79A8C, 7.5:1) for spending amounts and the
        "Troškovi" legend and bar, with "over" also getting a warning mark.
      - "+ Trošak / Prihod" too heavy (52 high, full-width). Mine: two
        floating 44-high pills at the bottom right, no bar, so one more
        transaction shows; alternatives a slim pair and one split pill.
        Home uses the same pair, so whatever he picks should go there too.
      **Chosen 14 December and built** (OTA 01a274d5): jars A, buttons 1,
      expense amounts stay white for now (coral is a one-line colour change if
      he wants it later). JarStrip draws tinted opaque tiles (`blend()` in
      `components/money/parts.js`: Android shows elevation through
      see-through backgrounds), the + opens JarSheet on deposit, and the hint
      is `useOnceHint('moneyJars')`, gone on ✕, a tile tap or a +. A lone jar
      is laid out in a line. Search moved to the start of the filter row,
      out from under the floating buttons. Verified on the emulator: tiles in
      both households, quick deposit and delete in Test domacinstvo, hint
      dismissal. Not verified: the day theme. Known: at the very top of the
      page the floating buttons sit over the end of the filter chips while the
      hint shows; scrolling moves them. Day theme checked on the emulator on
      14 December, both Money and Home.
      Home followed the same day (OTA 01a274fd): "Plan" and "+ Trošak" are
      the same slim 44-high pills, right-aligned in the page (Home does not
      scroll, so they stay in place rather than float).
- [x] **From Lists**: a folder and its items. Replaced by the rethink
      ("Lists rethought" below), built 11 December: no folder screen, a list
      with sections, an item sheet instead of the item form. Owed before the
      move to the real app: carrying an item (reorder, or into a section).
- [x] **From the gear**: settings, the household, the activity log (built 15 December, queue item 3).
- [x] **Reached from anywhere**: notifications (built 14 December, queue item 4).
- [x] **Before the app**: the login screen, which is the first thing anyone
      ever sees. Built 17 December 2026 as Login C (welcome, then a sheet).

**Settled, 4 October 2026: no pond on these.** The horizon stays on the four
tab roots and nowhere else. A tab is a place you switch to, arrive at and look
around; a pushed screen is a place you go into to do one thing and leave. You
are on "add an expense" for eight seconds, and movement behind a field slows
the eye that is trying to read it — and the horizon costs 150 points of height,
which is exactly what a form with the keyboard up has none of.

They get a calm header in the Pond palette instead: same colours, same type, no
water. The pond is the place you come back to, not the wallpaper.

## The rest, which is not screens

- [x] **Onboarding**: empty states that teach, one guided first expense, at
      most three coachmarks on the screens they belong to.
- [~] **The mascot.** The frog exists and is on Home, sitting on its pad. It
      is drawn in code rather than generated as a picture, because it has to
      move: it breathes, it blinks and its eyes drift, all three slow and on
      counts that do not meet. Both themes come from one source and it renders
      at any size. See `design/MASCOT.md`, which also records that the style
      moved from flat to softly shaded — the pond it sits in is made of
      gradients, and a hard flat frog in front of them is a sticker.

      Canvas board: **"Maskota — nacrtana"**, beside the generated candidates
      that settled the look.

      It shipped broken once, on 4 October 2026: a shape module was renamed and
      only one of the two files using it was updated, so the component imported
      names that no longer existed and the home screen crashed on open. There
      is a test for that now — `__tests__/imports.test.js` checks every named
      import in `src` against what its module actually exports, because ESLint
      here has no resolver and cannot see it.

      What is left: the three poses that do a job — waving for onboarding,
      sitting for empty states, holding a lily pad over the figures in privacy
      mode, arms up for a moment worth marking. They wait for the screens they
      belong to, which do not exist yet.

- [~] **A name.** Pond is a working title he accepted quickly and wants to
      better. Nothing is published under it and nothing depends on it.
      **22 December 2026: "Pond Keep" for now; may change again before the
      Play Store.** Wanted: English only, one short memorable word if
      possible (he liked "Pondly" most, like Duolingo). Research notes:
      plain "Pond" is taken on the App Store (a screen-time app and another
      "Pond"); "Duo Tracker" no longer fits since a household can be more
      than two; no app named Pond Keep or Pondly in either store; "PONDLY"
      has a pending US trademark application in class 1 (chemicals, likely
      pond care, Blue Harvest Brands) and pondly.com / pondly.app are
      registered — a lawyer's look before spending on marketing. Serbian
      names (Lokvanj, Skupa…) rejected.
      Done (OTA 01a29d9a): the opening scene says Pond Keep (`APP_NAME` in
      `PondIntro.js`, the one place). Nothing else in Pond showed the name.
      Done at the switch (1.3.0): the name under the icon and the lily-pad
      icon. Still to do: the Android identifier (today
      `com.vladimir.expenseactivitytracker`; permanent once on the Play
      Store — he has not decided whether to change it), `MAIL_FROM` on
      Render, PRIVACY.md and PLAY_STORE.md. The canvas drawings of the
      opening still show "Duo Tracker".
      **Icon, 22 December:** he chose the lily pad over the frog ("simple
      and good enough for now"). Same leaf as the opening and the loader,
      simplified to read at 24 px; dark water behind; the leaf sits inside
      the adaptive-icon safe circle so no launcher shape cuts it. Files in
      `mobile/assets/pond/` (icon, adaptive foreground/background,
      monochrome for themed icons, splash leaf); `app.config.js` uses them
      for the design build only, also as the notification icon. Label under
      the icon: "Pond Keep (test)". Canvas board "Ikonica · Pond Keep".
      Takes a new Pond APK (EAS profile `design`); the real app keeps its
      icon until the switch.
- [x] **Home's pond as realistic as the opening — the frog unchanged**
      (asked 22 December). He rejected a redrawn realistic frog outright
      ("ni slucajno nemoj da si mi zamenio zabu") — it was deleted from the
      canvas and must not come back; the frog and its poses stay as they are.
      Built (OTA 01a29ddd), only the surroundings:
      - day is a blue sky with drifting clouds and snow on the summits;
        night is the opening's green-black sky with twinkling stars and
        fireflies by the reeds;
      - mountains are ridges of summits that run into each other
        (`ridge`, `snowCaps` in `pond/pondWaterScene.js`), not triangles;
      - the water is a gradient that mirrors the shore and the ranges in 12
        strips sliding on their own phases, with the light's path breaking
        up under the sun or moon, crests drifting, mist on the far edge;
      - the three cartoon wave bands are gone; the reeds' feet sink into
        darker near water instead;
      - pads are the opening's lily leaves (veins, spots, beads), squashed
        into the same boxes, so the frog sits exactly where it did;
      - by day the far shore is hazed and a soft shade sits behind the
        greeting, so "Danas nema ništa u planu" stays readable over it.
      New layers are in `pond/PondWater.js`; all motion is two
      `useFrogClock` clocks (stops off-screen, in the background, and with
      reduce motion). Checked on the emulator by night and by day; not yet
      checked on his phone for smoothness. Boards "Početna · realistično ·
      noć / dan (napravljeno)".
- [x] **Home's pond made identical to the board, and a real pad under the
      frog** (asked 22 December: "drvece iza zabe je previse vidljivo… napravi
      da bude 100% identicno… Lokvanj na kojem stoji zaba je sada mali
      previse"). The first realistic Home approximated the board and drifted:
      a tall band of pines, small mountains, other reeds, an 86-point pad the
      frog covered. Now the app draws the board's own shapes:
      - `pond/homePondArt.js` is generated from the board's generator
        (`gen21.py`, script `export_home_art.py` in the canvas scratch
        folder): the two ranges and snow, the low pine shore, reeds with
        cattails, stars, the light's path, crests, pads, fireflies, in board
        units (390 × 330, water at 176). Change the board, regenerate — do
        not hand-edit, or the two drift apart again;
      - `homePondLayout(width, height)` in `pond/pondWaterScene.js` scales it
        to the phone and gives HomeScreen the perch, so the frog stays on
        its pad; the old approximations (`ridge`, `snowCaps`, `skyStars`…)
        are gone;
      - the pad under the frog is the board's: 120 board units across
        (about 126 points, was 86), the biggest leaf on the pond, with the
        board's three rings; the frog itself is unchanged in drawing and size;
      - sun and moon sit where the board has them, smaller, and go behind the
        mountains in the crossing; the light's path moves with them;
      - the one deliberate difference: a soft shade behind the greeting for
        readability, full by day, a third of it by night.
      OTA 01a29f5b. Checked on the emulator by night and by day; not checked:
      smoothness on his phone and the day/night crossing itself.

## Not design, and on him

- [ ] His own list before Google Play: section 5 of `PLAY_STORE.md`. Remind him
      of it; he asked to be reminded (28 December 2026).
- [ ] The Google Play developer account (25 USD, one off).
- [ ] A list of 12 testers — Play requires them before a closed test can open.
- [ ] GitHub Pages switched on, for the privacy policy URL Play asks for.

None of this blocks the redesign, and all of it blocks shipping.

## Open questions

- Whether the leaf or the bloom marks the active tab was settled as the leaf,
  in both themes.
- How much of the pond belongs on screens that carry figures — settled as the
  horizon, and now seen on Money. Calendar and Lists get the same treatment,
  which is the next chance for it to be wrong.
- Whether screens you push into get the pond too — settled as no. See "Then
  the screens behind the tabs".

**From the first walk through the app in the emulator, 9 December 2026** —
seen, not yet decided, his call:

- ~~The inactive label of the switch on the water sits over the sun and is
  hard to read.~~ Fixed 10 December (update `01a2617f`), together with the
  Home greeting, which went missing where it crossed the snow on the peaks.
  The veil under the switches on Money, the calendar and the lists is darker
  (0.66 by day, 0.72 by night, from 0.42 and 0.5); the label of the other half
  is full strength instead of dimmed; and type that sits straight on the scene
  — the greeting, its line under it, those labels — wears a soft dark halo
  (`ON_WATER_HALO`, `waterVeil`, `WATER_LABEL` in `components/pond/onWater.js`).
  The halo darkens only the pixels around each letter, so the scene is
  untouched everywhere else. The theme picker in Settings ("Noć") keeps its own
  veil; it was already darker.
- ~~At night the chosen half of a switch is a dark pill on a dark veil.~~
  Decided 10 December from three options drawn on the canvas ("Prekidač noću
  — tri predloga"): by night the chosen half wears a green edge on a green
  wash, the same mark as the chips under it ("Zajedno"), so the screen has one
  sign for "chosen". By day it stays the light pill. Update `01a2618c`.
- ~~Choosing a day folds the month to its week, which moves the layout under
  the finger.~~ Decided 10 December: it folds. **Reversed 11 December:** the
  month stays open when a day is chosen; folding is by the handle only. Found
  at the same time: in the folded week the chosen day became a square after
  picking another day (Android dropped the corner radius when the fill was
  added to a view that had none). The circle is now redrawn when it changes;
  checked on the emulator, update `01a26402`.
- ~~Neither form says which day it is adding to.~~ Resolved below.
- ~~"76% less than last month" compares nine days of December with the whole
  of November.~~ Fixed 10 December (update `01a26177`): a month or year still
  running is set against the one before up to the same day, and the sentence
  says so — "58% više nego od 1. do 10. novembra". A finished period still
  compares with the whole one before. The shorter month stops at its last day
  (31 March against 1–28 February). `comparableRange` in `utils/money.js`.
- ~~A list's card counts its subfolders~~ ("54 stavke · 51 kupljeno") and the list
  itself does not ("39 od 41 kupljeno"). Folded into the Lists rethink
  (11 December): with subfolders as sections inside the list, the home row
  and the list header count the same items by construction.
- ~~Settings is still in the old style.~~ Built 16 December 2026 as Settings C,
  the member card. (The Personal/Together switch went with the receipt form,
  10 December.)
- ~~Neither form says which day it is adding to.~~ The two forms were the
  expense form and the plan form, both opened from a chosen day. The expense
  form prints its day at the top of the receipt (10 December); the plan form
  now opens on a quiet pill with the day, "Nedelja, 6. decembar 2026."
  (update `01a261f9`). The income and savings forms were never part of this:
  they have their own date field, where the day is chosen.

## Fixed after that walk, 9 December 2026

Found by tapping through the design build in the emulator (see `SETUP.md`,
section 10), fixed the same night:

- Home's "Add expense" opened the form inside the calendar's stack. When the
  calendar had not been opened yet, the form became its only screen — no back
  arrow, and the Calendar tab showed the form from then on. It opens over Home
  now, in Home's own stack.
- The week row came out in English (Mon, Tue): it read the calendar's language
  before it was set.
- The calendar legend called the plans dot "Lista"; it says "Planovi".
- A fresh install of the design build started on the old blue theme. It starts
  on the pond by day.
- Numbers followed the phone's language instead of the app's ("49,720" on a
  phone set to English). They are formatted by hand now, like the dates —
  `src/i18n/numberFormat.js`.
- Category colours went by rank in each view, so one category changed colour
  between screens, and the largest was always the first person's blue. They
  follow the household's category list now and never use the people's blue
  or pink — `src/utils/categoryColor.js`.
- Counts take Serbian plurals: "1 stavka", "3 stavke", "5 stavki"; also "još
  1 dan". A translation opts in with `_one` / `_few` keys — `src/i18n/plural.js`.

## Money went blank, 9 December 2026

His report: on Novac → Analiza, choosing Godišnje, or Prihodi then Godišnje, or
Štednja showed nothing at all, and only appeared seconds later after stepping
to another card and back. Reproduced in the emulator: the year of savings drew
an empty screen with a scrollbar beside it — the content was there and could
not be seen.

**The cause.** Each switch faded the content out and in. The fade ran on the
native side, on a value attached to a view that was taken off screen and put
back as the screen moved between "loading" and "loaded". When the last view a
native-driven value is attached to goes away, React Native detaches the value,
and detaching stops whatever animation is running on it — so the fade stopped
at nearly zero and the content came back invisible. Leaving and returning
rebuilt the screen and started over, which is why that "fixed" it. The rule now
lives in `src/components/useContentFade.js` and in the `rn-gotchas` skill: the
faded view stays mounted for the life of the screen; loading, failed and empty
states are drawn *inside* it, never *instead* of it.

**Why it also took seconds.** Every period, type and person was a separate
request to the server, and Money's two faces each downloaded the full expense
history separately. The money half of the app now reads three lists — every
expense to the end of this year, all income, all savings — through one place,
`src/api/history.js`, so all screens ask in exactly the same words and share
one copy. Every figure on Sada, Analiza and Ušteđevina is worked out on the
phone from those lists (`src/utils/money.js`, the server's own rules, with
tests). Switching month, year, type or person makes no request at all; the
first open of Sada went from six requests to four; a screen opened after
another one has read the lists draws its answer on the first frame. Opening a
day from a bar in the chart is drawn in about a quarter of a second, from the
same lists.

**Found on the way, fixed with it:**

- The cache stored an answer that had left *before* a save and came back
  *after* it, so for 45 seconds every screen said the save had not happened.
  Reads now carry the generation they started in and are not kept across a
  write.
- Two screens asking for the same thing at once sent two requests; now one.
- An old copy brought up from the disk while offline was then counted as fresh
  for 45 seconds — no stale notice, and no retry of the network.
- A read that hung kept its skeleton forever. Reads give up after 20 seconds
  and fall back to the last good copy. Writes have no such limit on purpose: a
  write that timed out on the phone may still have landed, and repeating it
  would duplicate it.
- Pull-to-refresh within 45 seconds of the last read did nothing; it drops the
  cache now, on Money, Home and Savings.
- Home added dinars and dollars into one figure. It shows the preferred
  currency, or whichever the month mostly used.
- Savings had no failed state (it showed "no savings yet" with no
  connection), and a failed delete said nothing. Its list was headed "All
  expenses"; it says "Sve uplate i isplate".
- The day-of-expenses screen could show the previous day's list under the new
  day's date while the new one loaded.
- The calendar read a fixed window around today, so two months back the grid
  had no dots and every day said "nothing planned". The data follows the month
  on screen, and the chosen day's months are read too, so browsing ahead no
  longer empties the panel under the grid. "Nothing planned" waits until the
  day has actually been read.
- The chosen day in the calendar hid its dots. In the month grid the library
  draws a 32pt circle sized for its own font; Outfit is taller, so the dots
  hung off the circle's edge, green on green. The circle is 38pt now, as the
  canvas already drew it, and the dots on it are white. The folded week row hid
  them under the chosen day on purpose; it shows them now (update `01a25908`).
- Every toast re-rendered every screen in the app twice, once as it came and
  once as it went — right when a form has just closed. The settings,
  categories and data-event providers did the same on any change of theirs.
  Their values are held still now.

Verified in the emulator, design update `01a258d0`: all three scenarios from
his report draw immediately, as do month switching on Sada, Ušteđevina, the day
screen from a bar, and the calendar three months away. 230 tests pass.

**The backend, same day, with his yes** (both live on Render with the push):

- [x] Every request looked the user and the household up in the database, one
      after the other, before doing any work — two round trips to Atlas each
      time, and a screen opening sends three or four requests at once. The
      answers are remembered for a minute (`backend/src/utils/authCache.js`),
      and any write to a user or a membership forgets all of them, so leaving
      a household still takes access away on the next request. Tested both
      ways: with the forgetting switched off, the leaving test fails. How many
      milliseconds it saves depends on how far Render is from Atlas, which was
      not measured: the only route that touches the database without signing
      in is the login, and its limit of ten tries in fifteen minutes is shared
      with his own phone on the same network.
- [x] The list routes built a full Mongoose document for every record. They
      read plain objects now (`.lean()`): for 2,000 expenses, about 33 ms of
      work became about 1 ms on the development machine, and Render's small
      instance is slower than that machine. A plain object does not get the
      schema's defaults, so a record saved before `currency` existed would have
      come back with no currency; `backend/src/utils/plain.js` puts them back
      with Mongoose's own `applyDefaults`, and a test inserts exactly such a
      record and fails if they are not.

Still a proposal, his call: the server sits in the US, and each request from
Belgrade spends 260–650 ms before the first byte. Moving Render and the Atlas
database to Frankfurt would save roughly 150 ms on every request the app makes.
Render cannot move a service in place, so it means a new service and a
switch-over.

## Lists rethought — built, 11 December 2026

His report: nobody feels like adding to a list, because it looks like too much
work; and the subfolders are the worst of it — they blend into the screen, it
is not clear when you are inside one or what is in it. Both halves, wish list
and To-Do. Drawn on the canvas as "Liste — novi predlog, dodir po dodir" and
"Liste — namirnice, To-Do i uređivanje": an overview board and nine screens,
each with every tap numbered on the phone and explained beside it. He said
"Pravi ga"; built the same day in Pond (test) from
`docs/superpowers/plans/2026-12-11-lists-rethink.md`. What differs from the
drawing, and what was decided on the way, is under "As built" below.

What the proposal changes, and why:

- **Adding without going in.** A quick-add bar sits at the bottom of the Lists
  home and of every list: a chip naming where the item goes ("Namirnice ▾"),
  the field, a send button. Enter adds and keeps the keyboard up for the next
  one. Today adding to a subfolder takes five taps and a whole-screen form;
  the bar takes two or three. The folder-name field leaves the top of the
  screen, because a list is made rarely and an item added daily; "Nova lista"
  is a sheet.
- **Subfolders become sections.** Headings inside the one list, each with its
  count and its sum, collapsible; no screen inside a screen. The server
  already allows only two levels (`routes/categories.js`: "Folders can only
  nest two levels deep"), so a child category simply renders as a section:
  existing subfolders turn into sections of the same name with everything in
  them, and no data or server change is needed. Items sitting directly in the
  root show as "bez odeljka".
- **Details only when needed.** Tapping an item opens a sheet — name edited in
  place, price, link, note, reminder, where it is — instead of the full item
  form. No Save button; deleting one item is undone from the toast rather
  than confirmed. Deleting a whole list is the one thing that asks, and says
  how much it removes.
- **Typing does the work.** A trailing number becomes the price, shown as a
  chip that can be dismissed; a pasted link goes to the link field. For
  groceries, suggestions from what this list has had before ("Mleveno meso
  6×"), skipping what is already on it.
- **A list says something before it is opened.** Each list is one row with its
  own icon and colour, the first items in it, how many are waiting, what they
  cost, and a ring round the icon that fills as things are bought.
- **To-Do on the same pattern**, square boxes and due times instead of
  prices. "Uskoro" at the top gathers tasks with a reminder from every list,
  ticked off where they stand — it replaces the "Svi zadaci / Po folderu"
  toggle.

Open until he decides: whether price-from-the-last-number misfires often
enough on names like "Tiganj 28" to want a currency word ("3200 din")
instead.

### As built

- **Server, four new fields, live since 11 December 2026.** A list keeps
  `icon`, `color` and `sortBy` (as added, or by price); an item keeps
  `purchasedBy`. The old app ignores them. Pushed with his yes ("posalji sve
  na github/render"), and checked after Render deployed: a picked icon and
  colour survive a restart, and "Kupljeno" shows the buyer's name.
- **Without a picked colour**, a list is coloured by how old it is among the
  others, not by where it sits — carrying a list to the top first repainted
  it and every list it passed.
- **Typing.** A bare trailing number takes the app's currency from Settings;
  × on the price chip keeps the number in the name. Suggestions come from
  what this phone has seen on the list, kept on the phone (a reinstall starts
  them over); a suggestion that is already bought brings that item back.
- **Ticking** waits one second before the row moves to "Kupljeno", so a
  second tap takes it back. "Obriši kupljeno" waits five with "Vrati".
- **Item details** save the fields that changed in one call when the sheet
  goes; "Kupljeno" from there sends the tick in the same call. Who added it
  and who bought it are shown as the name only — Serbian needs a gender for
  "Kupio/Kupila" and the app does not know it.
- **Sections** are made from ⋯ → "Dodaj odeljak"; a long press on a section
  gives rename, move up or down (only where there is room) and delete, which
  keeps the items on the list. Items move between sections through "Gde je".
- **Lists on the home** are carried into a new order by a long press, with
  no handle on the row (board 1 has none).
- **Offline, two things wait for the connection** (from the final review):
  deleting a section, because the offline queue drops a write the server
  refuses and goes on, so the delete could arrive before a move and take the
  item with it; and adding to a list made offline, which the server would
  refuse under its stand-in id. Both say so instead of failing quietly.
- **Enter after a bare name** brings back the bought item of that name, as
  tapping the suggestion does, rather than adding a second one.
- **Not built: carrying an item.** Neither reordering items by hand nor
  dropping one into a section. It is owed before the redesign replaces the
  real app.
- **Tested** on the emulator in the "Test domacinstvo" household, never in
  "Vladimir & Tijana": adding (a price, a link, a price in euros), ticking with
  the grace, un-ticking from "Kupljeno", clearing with undo, Enter bringing a
  bought item back, suggestions, the price chip, item details (currency,
  reminder by "Izaberi dan"), sections (add, rename, collapse, move an item in
  by "Gde je", add straight into one from the bar, delete keeping the items),
  icon and colour, "Po ceni", the buyer's name, deleting a whole list, carrying
  lists, and To-Do tasks by "Večeras", "Sutra 09:00" and "Izaberi dan" showing
  in "Uskoro" in time order and ticked off from there. Not tested: auto-scroll
  while carrying a list (too few lists to scroll).
- **Found on the last walk and fixed:** renaming a section typed after the old
  name instead of over it (the field focused before the name arrived); the
  reminder date sat at the top of its row; a list with one price in dinars and
  one in dollars summed the dollars — a tie now sums the app's own currency;
  "Obrisati listu?" said "u 1 odeljka" — it no longer counts the sections.

## The expense form as a receipt, 10 December 2026

His report: the category pills under the amount were a heap, and "Vrsta" was a
plain segment with its label hard against the left. Three directions were drawn
on the canvas ("Kategorija i vrsta — tri predloga", then "Dorađeno"), and he
chose **A as a receipt**. Built in Pond (test) only, behind `IS_DESIGN`; the
app in daily use keeps the pills. Update `01a25e82`, checked in the emulator by
night and by day. He may still ask for changes once he has used it.

- **The form is a till slip** (`components/receipt/Receipt.js`): torn along the
  top, a printed heading with the day (and the time, for one being written
  today), dashed rules and a perforation with a notch out of each side. The
  printed lines are IBM Plex Mono — a new font package, JavaScript and font
  files only, so it travels over the air.
- **Two rows, always** (`CategoryGrid`): seven categories ordered by how often
  the household used them in the last 90 days, and "Još N" opening the rest in
  a sheet (`CategorySheet`): alphabetical, searchable, with the letters down
  the side. One picked there takes the seventh place, so the choice is never
  hidden. A new expense starts on the most used category. The form stays the
  same height with 10 categories or 40.
- **What it does to the month**: one printed line under the grid, "GORIVO ·
  DECEMBAR …… 8.200 → 9.769", in the form's currency, leaving out the expense
  being edited. Read from the expense history the phone already holds (the
  list Money reads), so the server is asked nothing new.
- **Icons from the name** (`utils/categoryIcon.js`): categories are free text,
  so the drawing is guessed from words in the name, Serbian or English; a name
  with no match wears its initials. The colours are the ones the charts already
  give each category (`categoryShades`). With many categories the nine colours
  repeat, so the icons carry most of the difference.
- **Whose**: the people's own circles and a switch — on is shared — instead of a
  labelled segment. Still hidden for a household of one.

## The amount field and the keyboard, 9 December 2026

His report: on "Add expense" the empty field's 0 sat too high, out of line with
the currency and the rest of the form; amounts had no thousands or decimals;
and on every form the keyboard left an empty band between the buttons and the
keys. Update `01a25920`, checked in the emulator on the expense, income and
change-password forms.

- **The figure is drawn, not typed into.** Android gives a TextInput no
  baseline, so the field could not line up with the currency beside it. The
  figure, the decimals still to come and the currency are now one piece of
  text on one baseline, with a blinking caret; the keyboard goes to an input
  kept out of sight, and tapping the figure brings it back.
- **It reads like a till:** an empty field shows a faded "0,00"; typing 1569
  shows "1.569" and a faded ",00"; a comma or a point moves into the decimals.
  Separators follow the app's language, like every other amount in it — so
  "1.569,00" in Serbian and "1,569.00" in English. `src/utils/amountInput.js`,
  with tests; the canvas's "Add expense" artboard draws it the same way.
- **Decimals typed with a comma were being lost.** The decimal pad offers both
  ',' and '.', and parseFloat("1569,50") is 1569. Every amount, the wish-list
  price included, now goes through `cleanAmount`, which takes either.
- **The empty band above the keyboard was the tab bar.** A screen made room for
  the keyboard's whole height, but a screen inside a tab ends where the tab bar
  starts, so every form was lifted by the tab bar as well. `Screen` now measures
  how much of itself the keyboard actually covers. The keyboard reports its
  position from the top of the screen and `measureInWindow` from below the
  status bar, which is added back — found by logging both on the emulator.

## The theme switch, 15 December 2026

He found switching Night to Day slow ("like 5 FPS") and the member card going
blank white. Two causes. The day-to-night palette was blended in 24 steps and
lived in ThemeContext, so every component that reads the theme (about 100)
re-rendered 24 times in a second and a half. Now the app's colours change
once, at the tap, and only the sky (sun, moon, scene colours) still travels,
from its own `useNightness()` context. And the card lost its contents on
Android when one view swapped a border for elevation; shadow and clipping are
now on separate views (OTA 01a278cf, commit dbf8a1f).

Performance pass, in the order he agreed to take them:
1. ~~Hidden tabs re-render.~~ Done (OTA 01a278db): `freezeOnBlur` on the tabs
   and every stack, so a screen you are not looking at waits and catches up
   when you return. Measured on the emulator with a temporary timer, with all
   four tabs opened first: a language change took 257–375 ms before, 123–161
   ms after. Checked that Calendar and Money show the new language as soon as
   they are opened.
2. ~~Long lists drawn whole.~~ Dropped after measuring (16 December). The
   long lists of the redesign (the Money feed, the agenda, a jar's history,
   notifications, the activity log) already draw only the visible rows;
   Analysis is charts, not a list. Timed on the emulator with real data, first
   render to first paint: Analysis 68 ms, Lists home 93 ms, an open list 31 ms,
   a calendar day 35 ms. Nothing there for virtualising to win.
3. ~~Context providers re-rendering their readers.~~ Dropped after
   measuring (16 December). The notifications poll sets the same unread count
   it already has, and React skips a state update to an identical value, so
   nothing re-renders. Counted on the emulator with render counters on Home,
   the Money feed and the four providers: 0 renders in 70 s idle on Home and
   0 in 70 s idle on Money (two polls and four offline-queue retries in each).
   Returning to a tab costs one render (Home 56 ms, Money feed 45 ms).
4. The Home scene redraws whenever Home does. Not started.

## Rules this redesign is held to

- Character everywhere there are no numbers; where an amount is on screen, it
  is calm and precise. The mascot may cover a figure in privacy mode; it never
  stands beside one.
- Nothing new is drawn on a screen before the colour, spacing and type come
  from the tokens.
- Movement is slow, small, and out of step with itself. Anything that repeats
  on a shared beat gets noticed, and noticed movement above figures competes
  with them.
- Every tappable thing is at least 48dp, and colour never carries a meaning on
  its own.
