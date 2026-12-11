# Lists rethink — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Lists tab of Pond (test) — wish list and To-Do — with the approved proposal: a quick-add bar, subfolders shown as sections, item details in a sheet, list rows that summarise themselves, and "Uskoro" on To-Do.

**Architecture:** Two new screens (`ListsScreen`, `ListScreen`) take over the routes `WishlistHome` and `WishlistFolder` only when `IS_DESIGN`; the old screens stay untouched for the real app. All logic that can be pure (parsing what was typed, summaries, sections, history suggestions, section deletion) lives in small tested modules under `src/utils/`; the components under `src/components/lists/` only draw. Data stays in the existing `Category` and `WishlistItem` documents; the server gains four optional fields and nothing else.

**Tech Stack:** Expo SDK 54 / React Native 0.81.5 (Hermes, no full ICU), react-native-svg 15, AsyncStorage 2.2, @react-native-community/datetimepicker 8.4; Express + Mongoose backend tested with node:test against the `-dev` database.

**Spec:** `docs/REDESIGN.md`, section "Lists rethought — proposal, 11 December 2026", and the canvas boards `ListsNewOverview` … `ListsNewMenu` (https://claude.ai/artifact/FZPPbbmEo6aRk3ub8v7CgQ). Approved by him on 11 December 2026 ("Pravi ga").

## Global Constraints

- The new UI exists only when `IS_DESIGN` is true. `WishlistScreen`, `WishlistFolderScreen` and `WishlistItemFormScreen` are not edited.
- Every user-facing string goes into `src/i18n/translations.js` in both `en` and `sr`, under new `lists.*` keys; existing keys are not renamed (the old screens use them). `__tests__/translations.test.js` enforces parity.
- Numbers through `formatNumber` (`src/i18n/numberFormat.js`) or the `Money` component (`src/components/AmountText.js`); dates through `src/i18n/dateFormat.js`. Never `Intl` or `toLocale*`.
- Screens write only through `CategoriesContext` and `WishlistItemsContext` (optimistic, offline queue). No `client.*` calls from screens or components.
- Any drag is JS-driven (`useNativeDriver: false`), transforms cleared in `useLayoutEffect` keyed on the order (see the `rn-gotchas` skill).
- Tappable rows are at least `HIT` (48) high.
- No test data in the shared household. Writes are tried on the emulator inside a separate household named "Test", which Tijana is not a member of.
- The backend change is pushed only after his explicit OK (a push touching `backend/` is live on Render within a minute).
- Pond is published only with `cd mobile && npm run ota:design -- "…"`. The emulator runs the same Pond APK as his phone, so every emulator check is an OTA his phone receives too: the Lists tab on Pond is half-built between Task 6 and Task 12, and he is told so.

## Decisions taken in this plan (my calls, listed for him to check)

- **Saved on the server:** a list's icon, colour and sort order (`Category.icon`, `.color`, `.sortBy`) and who ticked an item off (`WishlistItem.purchasedBy`). They must be the same on both phones. Old app ignores them.
- **Kept on the phone only:** the suggestion history ("Mleveno meso 6×") and the last list the bar pointed at. The history is built from every item the phone has ever seen in that list, so both phones end up with nearly the same suggestions; reinstalling the app starts it again. No server change for it.
- **Price from the last number**, only in the wish list. "3.200", "3200", "3200 din", "15€", "1.569,50" are prices; the name must not end up empty. The chip's × puts the number back into the name.
- **Sums** count open items in the list's most common currency and are always shown with "≈" (wish-list prices are estimates); items in another currency are left out, not converted.
- **Reminder shortcuts** in the To-Do bar: "Danas uveče" = today 20:00, offered until 19:30; "Sutra ujutru" = tomorrow 09:00; "Izaberi dan" opens the date and time pickers.
- **Items sitting directly in a list** (not in a section) are shown first, with no heading.
- **"Obriši kupljeno"** hides the items at once and deletes them when the "Vrati" toast runs out (5 s); deleting one item uses today's delete-then-re-add undo. Deleting a list is the only thing that asks.
- **Deleting a section** moves its items to the list first and deletes the section only after every move has landed or been queued; a move the server refuses stops the deletion.
- **Not in this build, recorded in `REDESIGN.md` as owed before the redesign replaces the real app:** dragging an item to reorder it or into another section (moving is done from "Gde je" in the item sheet). Dragging lists on the home *is* in this build (Task 11).

## Review Focus

1. **Deleting a section while offline.** The server deletes everything under a folder it deletes; if the moves had not been sent first, items would vanish. Expected: items end up in the list. Pinned in Task 4 (`deleteSectionKeepingItems` tests). Corrected after the final review: the offline queue stops only at a write that got no answer; one the server refuses is dropped and the next goes on (`OfflineQueueContext.js`). So the section is deleted only once every move has landed — not while a move is queued, an item in it has a stand-in id, or other writes are waiting — and otherwise says it waits for the connection.
2. **Numbers that are part of the name.** "Tiganj 28", "iPhone 15", "Mleko 1,5%". Expected: "Tiganj 28" does become a price (the rule is "last number"), but × undoes it in one tap; "1,5%" is not a number token and stays in the name. Pinned in Task 2.
3. **A list made offline.** Its id is `temp-cat-N` until the server answers, then changes. Expected: the open list and the bar's target keep pointing at it. Pinned in Task 3 (`findCategory` fallback tests).
4. **Mixed currencies in one list.** Expected: a EUR item does not get added to an RSD sum. Pinned in Task 3.
5. **Typing something already bought.** Expected: "jaja" with "Jaja" ticked off brings that item back (with its note) instead of a second "Jaja"; "mleko" is not suggested while "Mleko" is still open. Pinned in Task 4.

---

### Task 1: Server — list look and who bought it

**Files:**
- Modify: `backend/src/models/Category.js`, `backend/src/models/WishlistItem.js`
- Modify: `backend/src/routes/categories.js` (POST `/`, PUT `/:id`), `backend/src/routes/wishlist.js` (GET `/items`, PUT `/items/:id`)
- Test: `backend/tests/categories.test.js` (new `describe` blocks)

**Interfaces:**
- Produces: `Category.icon: string|null` (lowercase key, `/^[a-z]{2,12}$/`), `Category.color: string|null` (`/^#[0-9a-fA-F]{6}$/`), `Category.sortBy: 'manual'|'price'` (default `'manual'`); `WishlistItem.purchasedBy: ObjectId|null`, populated with `name` in GET `/items`.

- [ ] **Step 1: Write failing tests** in `categories.test.js`:
  - `describe('list look')`: `a list is created with an icon and a colour` (POST with `icon: 'basket', color: '#10B981'` → 201, body echoes both); `icon, colour and sort can be changed on their own` (PUT `{ sortBy: 'price' }` alone → 200, name unchanged); `a bad colour or sort is refused` (PUT `{ color: 'red' }` → 400, `{ sortBy: 'random' }` → 400); `icon and colour can be cleared` (PUT `{ icon: null, color: null }` → both null).
  - `describe('who bought it')`: `ticking an item off records who did it` (PUT `{ purchased: true }` → `item.purchasedBy` equals the user id; GET `/items` returns `purchasedBy.name`); `unticking clears it` (→ `purchasedBy: null`).
- [ ] **Step 2: Run** `cd backend && npm test` — the new tests fail, the rest pass.
- [ ] **Step 3: Implement.** Schema fields with defaults `null`/`'manual'`. POST accepts `icon`, `color`; PUT accepts `icon`, `color`, `sortBy`, and the "name or parent is required" guard becomes "at least one of name, parent, icon, color, sortBy". Validation errors are 400 with a message naming the field. `purchasedBy = req.userId` when `purchased` turns true, `null` when it turns false. GET `/items` adds `.populate('purchasedBy', 'name')`.
- [ ] **Step 4: Run** `cd backend && npm test` — all pass.
- [ ] **Step 5: Commit** (`Let lists keep an icon, colour and sort; record who bought an item`). **Do not push** until he says yes; mobile tasks do not depend on the push being live (unknown fields are ignored by an old server, missing ones read as defaults).

### Task 2: What was typed — `quickAdd.js`

**Files:**
- Create: `mobile/src/utils/quickAdd.js`
- Test: `mobile/__tests__/quickAdd.test.js`

**Interfaces:**
- Produces:
  - `parseNumberToken(token: string) -> number|null`
  - `parseQuickAdd(text: string, { prices = true } = {}) -> { title: string, price: number|null, currency: 'RSD'|'EUR'|'USD'|null, link: string|null }`
  - `reminderChoices(now: Date) -> Array<{ key: 'tonight'|'tomorrowMorning', at: Date }>`

- [ ] **Step 1: Write failing tests.**
  - `parseNumberToken`: `'3200'→3200`, `'3.200'→3200`, `'1.569,50'→1569.5`, `'1,569.50'→1569.5`, `'1569,50'→1569.5`, `'3,2'→3.2`, `'1,5%'→null`, `'28cm'→null`, `''→null`.
  - `parseQuickAdd`: `'Tiganj 28 cm 3200'` → `{ title: 'Tiganj 28 cm', price: 3200, currency: null, link: null }`; `'Patike 15€'` → price 15, currency `'EUR'`; `'Kafa 450 din'` → price 450, `'RSD'`; `'Tiganj 28'` → title `'Tiganj'`, price 28; `'3200'` → title `'3200'`, price null; `'Mleko 1,5%'` → price null; `'Lampa https://ikea.rs/x 12490'` → title `'Lampa'`, link `'https://ikea.rs/x'`, price 12490; `'Lampa www.ikea.rs/x'` → link `'www.ikea.rs/x'`; `{ prices: false }` with `'Kupiti 2'` → title `'Kupiti 2'`, price null; surrounding and double spaces collapse.
  - `reminderChoices`: at 2026-12-11 10:00 → `tonight` is 2026-12-11 20:00 and `tomorrowMorning` 2026-12-12 09:00; at 19:30 → only `tomorrowMorning`; at 2026-12-31 22:00 → `tomorrowMorning` is 2027-01-01 09:00.
- [ ] **Step 2: Run** `cd mobile && npx jest __tests__/quickAdd.test.js` — fails (module missing).
- [ ] **Step 3: Implement.** Separator rule for `parseNumberToken`: when both `.` and `,` appear, the last one is the decimal mark; when one kind appears, a single occurrence followed by 1–2 digits is decimal, groups of exactly 3 digits are thousands. Currency words (case-insensitive, also glued to the number): `din|dinara|rsd → RSD`, `€|eur|evra|e → EUR`, `$|usd → USD`. Link = first token matching `/^(https?:\/\/|www\.)\S+$/i`.
- [ ] **Step 4: Run** the same command — passes.
- [ ] **Step 5: Commit** (`Read a price and a link out of one typed line`).

### Task 3: Lists as data — `listModel.js` and `listLook.js`

**Files:**
- Create: `mobile/src/utils/listModel.js`, `mobile/src/utils/listLook.js`
- Test: `mobile/__tests__/listModel.test.js`

**Interfaces:**
- Consumes: `CATEGORY_PALETTE` (`utils/categoryColor.js`), `categoryIcon`, `monogram` (`utils/categoryIcon.js`), `leadingCurrency` (`utils/money.js`).
- Produces (`listModel.js`; `categories` is one scope's array from `CategoriesContext`, `items` the array from `WishlistItemsContext`):
  - `childrenOf(categories, listId) -> Category[]` (by `order`)
  - `subtreeIds(categories, listId) -> string[]`
  - `findCategory(categories, ref: { id, name, parent }) -> Category|null` — by `_id`; when `ref.id` starts with `temp-` and is gone, by `name` + `parent` (null for a list).
  - `sortOpen(items, sortBy: 'manual'|'price') -> Item[]` — manual by `order`; price descending, unpriced last, then by `order`.
  - `sumOf(items) -> { amount: number, currency: string }|null` — open priced items in the leading currency only.
  - `listSummary(list, categories, items, { previewCount = 3 } = {}) -> { open, done, total, sum, preview: string[], more: number, progress: number }`
  - `homeGroups(lists, categories, items) -> { active: Category[], finished: Category[] }` — finished: `total > 0 && open === 0`.
  - `sectionsOf(list, categories, items, sortBy) -> Array<{ id: string, name: string|null, open: Item[], count: number, sum }>` — first entry is the list itself (`name: null`), then each section.
  - `boughtOf(list, categories, items) -> Item[]` — newest `purchasedAt` first.
  - `soonTasks(todoCategories, items, now: Date) -> Array<{ item, listName: string, urgent: boolean }>` — open items with `reminderEnabled && reminderAt`, by `reminderAt`; urgent when before the end of today.
  - `Target = { listId: string, sectionId: string|null, listName: string, sectionName: string|null }` — where the bar adds; names are kept so a target made while offline survives its ids changing.
  - `resolveTarget(categories, target: Target) -> { list: Category, section: Category|null }|null` — through `findCategory`; a section that is gone falls back to its list.
  - `targetLabel(categories, target: Target) -> string` — `'Za stan · Kuhinja'` or `'Namirnice'`.
- Produces (`listLook.js`): `listColor(list, lists) -> string` (`list.color` or palette by position among `lists`), `listGlyph(list) -> { icon: string|null, letters: string }`.

- [ ] **Step 1: Write failing tests** with a fixture of one list "Za stan" (sections Kuhinja, Kupatilo), a list "Namirnice", and items covering: priced/unpriced, RSD and EUR, bought and open, a reminder today and one in three days, a `temp-cat-1` list. Assertions: `listSummary` of Za stan counts section items (`open` 5, `done` 1, `progress` 1/6) and its `preview` starts with root items; `sumOf` with 2 RSD and 1 EUR item gives the RSD total only; `sortOpen(...,'price')` puts the 7.990 item before the 3.200 one and unpriced last; `homeGroups` sends an all-bought list to `finished` and keeps an empty one in `active`; `sectionsOf` first entry has `name: null`; `boughtOf` is newest first; `soonTasks` marks today `urgent` and not the other; `findCategory({ id: 'temp-cat-1', name: 'Putovanje', parent: null })` finds the real `Putovanje` after the temp row is gone; `targetLabel` gives `'Za stan · Kuhinja'`; `resolveTarget` with a deleted section returns its list and `section: null`; `listColor` returns `list.color` when set.
- [ ] **Step 2: Run** `npx jest __tests__/listModel.test.js` — fails.
- [ ] **Step 3: Implement** both modules.
- [ ] **Step 4: Run** — passes.
- [ ] **Step 5: Commit** (`Summarise lists, sections and upcoming tasks as plain data`).

### Task 4: History and section deletion — `listHistory.js`, `listActions.js`

**Files:**
- Create: `mobile/src/utils/listHistory.js`, `mobile/src/utils/useListHistory.js`, `mobile/src/utils/listActions.js`
- Test: `mobile/__tests__/listHistory.test.js`, `mobile/__tests__/listActions.test.js`

**Interfaces:**
- Consumes: `plainText` (`utils/categoryIcon.js`).
- Produces:
  - `emptyHistory() -> { entries: {}, seen: {} }`
  - `recordSeen(history, items, now: Date) -> history` — pure. Key = `plainText(title).trim()`. A new item id adds 1 to its entry's `count`; an id last seen bought and now open adds 1; each entry keeps the latest `title, notes, link, price, currency, lastAt`. `seen` keeps at most 600 ids, oldest dropped.
  - `suggest(history, query: string, openItems: Item[], limit = 3) -> Array<{ title, count, notes, link, price, currency }>` — query of 2+ letters, matched against the key's start or any word's start; skips keys of open items; by `count` then `lastAt`.
  - `restoreTarget(suggestion, listItems: Item[]) -> Item|null` — a bought item of the same key.
  - `useListHistory(householdId, listId) -> { history, suggestFor(query, openItems) }` — AsyncStorage key `listHistory:v1:<householdId>:<listId>`, records the list's items whenever they change, writes at most once a second.
  - `deleteSectionKeepingItems({ section, list, items, updateItem, deleteCategory, scope }) -> Promise<void>`
- [ ] **Step 1: Write failing tests.**
  - History: `a new item counts once, seeing it again does not`; `bought then back on the list counts again`; `'mle' suggests Mleveno meso (6) before Mlevena kafa (4)`; `Mleko is not suggested while Mleko is open, even typed as 'mleko'`; `a one-letter query suggests nothing`; `restoreTarget finds the bought Jaja`; `seen never holds more than 600 ids`.
  - Section deletion with jest mocks: `items move to the list before the section is deleted` (call order: every `updateItem(id, { category: list._id })`, then `deleteCategory(section._id, scope)`); `a queued move still lets the delete go ahead` (mock rejects with `{ queued: true }`); `a refused move stops the delete and rethrows` (mock rejects with `{ response: { status: 500 } }` → `deleteCategory` never called).
- [ ] **Step 2: Run** `npx jest __tests__/listHistory.test.js __tests__/listActions.test.js` — fails.
- [ ] **Step 3: Implement** the three modules.
- [ ] **Step 4: Run** — passes.
- [ ] **Step 5: Commit** (`Remember what a list has had, and keep items when a section goes`).

### Task 5: Contexts and toast

**Files:**
- Modify: `mobile/src/context/CategoriesContext.js`, `mobile/src/components/Toast.js`

**Interfaces:**
- Produces:
  - `addCategory(scope, name, parent, extras = {})` — `extras` (`{ icon, color }`) goes into the POST body and the optimistic row.
  - `updateCategory(id, scope, patch: { name?, icon?, color?, sortBy? }) -> Promise<Category>` — optimistic, reverts on a non-queued failure, exposed in the context value.
  - `toast.added(message: string, onOpen: () => void)` — success toast with an "Otvori/Open" action.
  - `useToastLift(px: number)` — while the calling screen is focused, the toast sits `px` higher (so it clears the quick-add bar).

- [ ] **Step 1: Implement** the four. The action label table in `Toast.js` gains `open: { en: 'Open', sr: 'Otvori' }`.
- [ ] **Step 2: Run** `npx jest` and `npx eslint src` — all pass, 0 errors (read the exit code).
- [ ] **Step 3: Commit** (`Let lists be created and restyled with a look; toast can open what it names`).

### Task 6: Lists home — `ListsScreen`

**Files:**
- Create: `mobile/src/components/lists/Sheet.js`, `ProgressRing.js`, `ListIcon.js`, `ListRow.js`, `SoonList.js`, `ActionSheet.js`
- Create: `mobile/src/screens/ListsScreen.js`
- Modify: `mobile/src/navigation/RootNavigator.js` (`WishlistHome` → `IS_DESIGN ? ListsScreen : WishlistScreen`), `mobile/src/i18n/translations.js`

**Interfaces:**
- Consumes: Task 3 (`listSummary`, `homeGroups`, `soonTasks`, `listColor`, `listGlyph`), Task 5.
- Produces:
  - `Sheet({ visible, onClose, children })` — modal from the bottom, backdrop tap and drag-down close it, rises with the keyboard (`useKeyboardHeight`). Modelled on `CategorySheet`.
  - `ActionSheet({ visible, title, actions: Array<{ key, label, detail?, destructive? }>, onPick(key), onClose })`
  - `ProgressRing({ size, progress, color, trackColor, children })`, `ListIcon({ list, lists, size = 44, progress })`
  - `ListRow({ list, lists, summary, scope, onPress, onLongPress })`
  - `SoonList({ tasks, onToggle(item), onPress(item) })`
  - Screen state other tasks plug into: `scope` (`'wishlist'|'todo'`), `target` (a `Target` from Task 3).

- [ ] **Step 1: Build** the screen as on boards 1 and 7: the existing water switch (copy the switch markup and styles from `WishlistScreen`); a summary line ("29 stvari čeka · ≈ 79.230 RSD" / "11 zadataka · 1 danas"); for To-Do, "Uskoro" first; the active lists as `ListRow`s; "Nova lista" (opens nothing yet — Task 10); "Završene · N" collapsed, tapping shows them. Loading, empty and stale follow the `screen-states` skill (skeleton rows, "Još nema lista", `StaleNotice`). Tapping a row navigates to `WishlistFolder` with `{ folder: list }`.
- [ ] **Step 2: Add** all new strings in both languages; run `npx jest` and `npx eslint src` — pass, 0 errors.
- [ ] **Step 3: Check** on the emulator (`npm run ota:design -- "Lists home, first cut"`, open Pond twice): both halves, day and night, a list with sections shows their items in its count, "Završene" opens. Screenshot each.
- [ ] **Step 4: Commit** (`Lists home: each list says what is in it`).

### Task 7: Quick add — `QuickAddBar`, `TargetSheet`

**Files:**
- Create: `mobile/src/components/lists/QuickAddBar.js`, `mobile/src/components/lists/TargetSheet.js`, `mobile/src/utils/useLastTarget.js`
- Modify: `mobile/src/screens/ListsScreen.js`, `mobile/src/i18n/translations.js`

**Interfaces:**
- Consumes: Task 2 (`parseQuickAdd`, `reminderChoices`), Task 3 (`resolveTarget`, `targetLabel`), Task 4 (`useListHistory`, `restoreTarget`), Task 5 (`toast.added`, `useToastLift`), `addItem`/`togglePurchased` from `WishlistItemsContext`.
- Produces:
  - `useLastTarget(householdId, scope) -> [Target|null, setTarget]` — AsyncStorage key `lists:lastTarget:v1:<householdId>:<scope>`.
  - `TargetSheet({ visible, scope, value, onPick(target), onNewList, onClose })` — every list of the scope with its sections indented beneath, the count waiting on the right, the chosen one green.
  - `QuickAddBar({ scope, target, onPickTarget, onOpen(target) })` — sits on the keyboard when it is up and above the tab bar when it is down (`useKeyboardTop`).

- [ ] **Step 1: Build** as on boards 2, 3, 6 and 7. Enter or the send button adds and keeps the keyboard up; an empty field does nothing; the toast says where it went ("Dodato u Za stan · Kuhinja") with "Otvori". The parsed price and link show as chips above the field; × on the price chip puts the number back into the text. Suggestions (up to 3) show above the field while typing; tapping one adds it, or brings back the bought item (`restoreTarget` → `togglePurchased`). In To-Do the bell offers `reminderChoices` plus "Izaberi dan"; the chosen time shows as a chip and goes into `addItem` as `reminderEnabled: true, reminderAt`. With no lists yet the bar's chip says "Nova lista" and opens Task 10's sheet.
- [ ] **Step 2: Run** `npx jest`, `npx eslint src` — pass, 0 errors.
- [ ] **Step 3: Check** on the emulator in the "Test" household: add "Tiganj 28 cm 3200" (chip 3.200 RSD, item lands with the price), add three in a row without the keyboard dropping, × on a price, a suggestion, a reminder shortcut, toast clears the bar. Screenshot each.
- [ ] **Step 4: Commit** (`Add to any list from the bottom bar, without opening it`).

### Task 8: An open list — `ListScreen`

**Files:**
- Create: `mobile/src/components/lists/ItemRow.js`, `mobile/src/components/lists/SectionHeader.js`
- Create: `mobile/src/screens/ListScreen.js`
- Modify: `mobile/src/navigation/RootNavigator.js` (`WishlistFolder` → `IS_DESIGN ? ListScreen : WishlistFolderScreen`), `mobile/src/i18n/translations.js`

**Interfaces:**
- Consumes: Task 3 (`findCategory`, `sectionsOf`, `boughtOf`, `listSummary`), Task 7 (`QuickAddBar` pointed at this list), `togglePurchased`, `deleteItem`.
- Produces: `ItemRow({ item, scope, fresh, onToggle, onPress })` (circle for wishlist, square for To-Do; price or reminder time on the right; the adder's initial in their person colour); `SectionHeader({ section, collapsed, scope, onPress, onLongPress })` (name, count, sum).

- [ ] **Step 1: Build** as on board 4: calm header with the list's icon, name, "9 čeka · ≈ 36.290 RSD · 6 kupljeno" and a ⋯ button; root items, then sections (tap collapses, long press opens the section menu from Task 10); the bar at the bottom pointed at this list (or the section last picked inside it). Ticking an item strikes it through and moves it to "Kupljeno" after 1 s unless tapped again. "Kupljeno · N" at the bottom expands in place: who bought it and when (`purchasedBy`, `purchasedAt`), tap the circle to put it back, "Obriši kupljeno" (deferred delete with "Vrati", see Decisions). A newly added item glows green briefly. The list is found with `findCategory` from `route.params.folder`; if it is gone, go back.
- [ ] **Step 2: Run** `npx jest`, `npx eslint src` — pass, 0 errors.
- [ ] **Step 3: Check** on the emulator, "Test" household: a list with two sections, collapse one, tick and untick, the 1 s grace, "Kupljeno" open, "Obriši kupljeno" and "Vrati", the real household's lists open read-only (look, do not tap). Screenshots.
- [ ] **Step 4: Commit** (`An open list shows its sections in one scroll`).

### Task 9: Item details — `ItemSheet`

**Files:**
- Create: `mobile/src/components/lists/ItemSheet.js`
- Modify: `mobile/src/screens/ListScreen.js`, `mobile/src/i18n/translations.js`

**Interfaces:**
- Consumes: `Sheet`, `TargetSheet` (for "Gde je"), `updateItem`, `deleteItem`, `addItem` (undo), `togglePurchased`, `cleanAmount`/`amountDisplay` (`utils/amountInput.js`).
- Produces: `ItemSheet({ item, list, scope, visible, onClose })`.

- [ ] **Step 1: Build** as on board 5: the name edited in place; "Dodao Vladimir · danas u 09:42"; price with currency (wish list only); link (opens with `Linking` when set); note; reminder (switch, then date and time pickers); "Gde je" opens `TargetSheet` and moves the item; "Kupljeno" ticks and closes; the bin deletes with `toast.undo`. No Save button: on close, only the fields that changed go to `updateItem` in one call.
- [ ] **Step 2: Run** `npx jest`, `npx eslint src` — pass, 0 errors.
- [ ] **Step 3: Check** on the emulator, "Test" household: edit each field, close, reopen; move an item to another section; delete and undo. Screenshots.
- [ ] **Step 4: Commit** (`Item details open from below and save themselves`).

### Task 10: Making and arranging lists — `NewListSheet`, list and section menus

**Files:**
- Create: `mobile/src/components/lists/NewListSheet.js`
- Modify: `mobile/src/screens/ListsScreen.js`, `mobile/src/screens/ListScreen.js`, `mobile/src/i18n/translations.js`

**Interfaces:**
- Consumes: `addCategory(..., extras)`, `updateCategory`, `renameCategory`, `reorderCategories`, `deleteCategory`, `dropItemsIn`, Task 4 `deleteSectionKeepingItems`, `ActionSheet`.
- Produces: `NewListSheet({ visible, scope, list?, onDone(category), onClose })` — with `list` it edits that list's icon and colour instead of creating.

- [ ] **Step 1: Build** as on boards 8 and 9. New list: name (the icon follows the name as it is typed until one is picked), a row of 14 icons, the 9 palette colours, "Napravi listu" → creates, opens the list and points the bar at it. ⋯ menu: Dodaj odeljak (an inline name field at the bottom of the list), Preimenuj listu, Ikonica i boja, Redosled (Ručno / Po ceni → `updateCategory({ sortBy })`, wish list only), Obriši kupljeno (with its count), Obriši listu (`Alert` saying how many items in how many sections; then `dropItemsIn` + `deleteCategory`). Section long press: Preimenuj, Pomeri gore, Pomeri dole, Obriši odeljak (items stay, `deleteSectionKeepingItems`).
- [ ] **Step 2: Run** `npx jest`, `npx eslint src` — pass, 0 errors.
- [ ] **Step 3: Check** on the emulator, "Test" household: create a list with a picked icon and colour, change them, add and rename a section, move it up, delete it with items inside (items stay), sort by price, delete the list. Screenshots.
- [ ] **Step 4: Commit** (`Make, restyle and arrange lists and sections`).

### Task 11: Reordering lists on the home

**Files:**
- Create: `mobile/src/components/lists/useDragReorder.js`
- Modify: `mobile/src/screens/ListsScreen.js`

**Interfaces:**
- Produces: `useDragReorder({ ids: string[], rowStep: number, onDrop(ids: string[]) }) -> { activeId, scrollProps, rowProps(id) -> { style, ...panHandlers } }` — the machinery from `WishlistScreen` (lines 98–303) lifted into a hook, unchanged in behaviour: long press picks the row up, rows step aside, edge auto-scroll measured from the list's own box, landing animation, transforms cleared in `useLayoutEffect` on the new order.

- [ ] **Step 1: Build** the hook and use it for the active lists only (not "Uskoro", not "Završene"). Drop → `reorderCategories(scope, ids)`.
- [ ] **Step 2: Run** `npx jest`, `npx eslint src` — pass, 0 errors.
- [ ] **Step 3: Check** on the emulator, "Test" household: carry the last list to the top with auto-scroll; no smear or jump on landing. Screenshots.
- [ ] **Step 4: Commit** (`Lists can still be carried into a new order`).

### Task 12: Ship and record

**Files:**
- Modify: `docs/REDESIGN.md`, the canvas (notes under the Lists boards only)

- [ ] **Step 1: Run** `cd mobile && npx jest` (all pass) and `npx eslint src` (exit 0); `cd backend && npm test` (all pass).
- [ ] **Step 2: Publish** `cd mobile && npm run ota:design -- "Lists rebuilt: quick add, sections, item sheet"`; note the Android update id.
- [ ] **Step 3: Walk** the whole flow once more on the emulator after the OTA, both halves, day and night; then delete the "Test" household's lists.
- [ ] **Step 4: Record** in `REDESIGN.md`: the proposal section becomes "built", with the Decisions above and the owed item drag; update the "From Lists" line. Add a short note on the canvas under board 1 saying it is built and what differs from the drawing. Read the canvas first; do not touch his boards.
- [ ] **Step 5: Commit and push** (mobile and docs only deploy nothing; the backend commit from Task 1 is pushed only if he has said yes).
