# Phase 11 sign-off — Agent 4 (fresh verifier)

Independent re-check of seven claimed fixes, ten spot-checks drawn at random from the three
earlier reports, and one judgement call. I had not seen any of this work before today and took
nothing in the other reports on trust.

**Build under test:** branch `phase-11-ai`, `git rev-parse HEAD` = `e1f5ad1`, **working tree dirty**
(21 entries in `git status --porcelain`) — that uncommitted tree *is* the thing under test. The six
files carrying the fixes were last written at 10:56 (`FoodAnalyzer.php`), 11:46 (`routes/api.php`)
and 11:56 (`Sheet.tsx`, `Controls.tsx`, `aiFoodLog.ts`, `AiFoodLogSheet.tsx`), all before my first
run. Nothing moved under me during the pass.

**Account:** `signoff-d@example.test` (user id 8) only. I never signed in as `signoff-a/-b/-c/-victim/
-live/-off/-noconsent` or as the admin.

**How the browser was driven:** Playwright 1.62.1, headless Chromium, `page.mouse.move/down/up` at
measured positions and `page.keyboard.type` only, through a copy of `tests/browser/phase11/harness.mjs`'s
`mouseClick` (re-measures and verifies `elementFromPoint` before every press). No `locator.click()`,
no `page.fill()`, no React-state injection. Assertions read `frontend/src/locales/*.json`, never
English literals.

**Live OpenAI calls made: 2.** Independently checkable:
`select id, user_id, feature, created_at from ai_usage_logs order by id` → rows **24** (07:13:45) and
**25** (07:16:11), both `user_id = 8`, both `food_analyze_text`, both `status = ok`, $0.000147 and
$0.000154, 146 s apart. Budget was 6. Everything else was driven with `page.route` interception, with
`curl` against validation failures that die before the provider, or by calling the matching stage of
`FoodAnalyzer` directly in PHP with a hand-written draft (real USDA lookup, no provider). `.env` was
not touched, no global AI setting was changed, no server was started or stopped, no migration was run
against MySQL, no application file or existing test was modified, and no git command that writes was
run.

Screenshots: `deliverables/test-reports/phase-11/signoff-screenshots/`, prefixed `V-`.
Throwaway scripts and raw output:
`C:\Users\SAIFUR~1\AppData\Local\Temp\claude\499704ac754254a4\0eb672ba-bd39-4433-a982-7b480825fa5d\scratchpad\agent4\`

---

## Summary

| | Claim | Verdict |
|---|---|---|
| A1 | Half-word match now flagged uncertain | **HOLDS** |
| A2 | Every `Select` has an accessible name at tablet/desktop | **HOLDS** |
| A3 | Closing the sheet returns focus to the opener | **HOLDS** (with a side effect — NEW-3) |
| A4 | Each throttled AI route counts its own requests | **HOLDS** (narrower than the claim's wording — see A4) |
| A5 | A bare 429 now says what happened | **HOLDS** for `/analyze`; two sibling paths were left alone |
| A6 | The per-minute refusal keeps "Try again" | **HOLDS** |
| A7 | Cancel no longer claims the app failed | **HOLDS**, and the 30 s give-up was not silenced |

Part B: **10 of 10 PASS**, with one claim that reproduced only in part (see B1) and one that I
record as **not verifiable by me** and tested only by proxy (B8).

Part C: BUG-3 is **still true**. `preparation` appears nowhere in `frontend/src`.

**Three findings of my own; none of them is a claimed fix that failed.** NEW-1 is a real bug in the
fallback the whole error design leans on, and it was recorded as working by all three earlier
reports. NEW-2 is the scope of the throttle fix. NEW-3 is a small side effect of the A3 fix on
keyboard focus during the manual hand-over.

---

## PART A — the seven claimed fixes

### A1 — a match sharing only half its words is flagged uncertain — **HOLDS**

**Claim.** The threshold was `overlap(...) < 0.5`; one matching word out of two is exactly 0.5, so a
two-word food sharing one word was never flagged. It is now `<= 0.5`, and the row must carry
`aiFood.review.checkThisOne` whatever `confidence` comes back as.

**Backend half — tested without the provider.** `app/Services/Ai/FoodAnalyzer.php:313` now reads
`<= 0.5`. I drove the real matching stage by invoking the private `withUsdaMatches()` through
reflection on the container-resolved `FoodAnalyzer`, so the USDA lookup, the ranking and the
threshold are all the shipped ones and only the model's draft is mine:

| drafted label | top USDA match it produced | `match_uncertain` |
|---|---|---|
| `Snickers bar` | Candies, CARAMELLO Candy Bar | **true** |
| `Mars bar` | Candies, MOUNDS Candy Bar | **true** |
| `protein shake` | Chocolate-flavored hazelnut spread | **true** |
| `zorblax fruit` | Fruit butters, apple | **true** |
| `wholemeal toast` | Bread, whole-wheat, commercially prepared, toasted | **true** |

and `overlap()` returns exactly `0.5000` for each of those pairs — `< 0.5` is false, `<= 0.5` is true.
So the old code could not have flagged any of them and the new code flags all of them.

**UI half — tested in the browser with canned `/analyze` bodies so I controlled `confidence` exactly.**
The canned bodies are not invented: they are the real output of the stage above, with only
`confidence` rewritten. Two rows per run — `Snickers bar` → *Candies, CARAMELLO Candy Bar* (52 g,
240.2 kcal, `match_uncertain: true`) and `Fried eggs` → *Egg, whole, cooked, fried* (92 g, 180.3 kcal,
`match_uncertain: false`).

| run | Snickers row | Fried eggs row |
|---|---|---|
| `confidence: medium` | **"Not sure about this one — check it" shown** | no warning |
| `confidence: high` | **"Not sure about this one — check it" shown** | no warning |

The opposite direction holds too: `fried eggs` → *Egg, whole, cooked, fried* scores `1.0000` overlap
and is not flagged, and a sample of ten ordinary foods (banana, white rice, Greek yogurt, peanut
butter, cheddar, olive oil, grilled chicken breast, scrambled eggs, fried eggs, Snickers with a
sensible `search_name`) produced **zero** false positives. The warning has not been turned into
wallpaper.

Screenshots `V-A1-snickers-medium.png`, `V-A1-snickers-high.png`.

**One live call spent on the end-to-end case, and it is worth reading.** Typing `a Snickers bar` for
real returned `label: "Snickers bar"`, `confidence: medium`, top match **`SNICKERS, BAR, PUMPKIN`**
(fdc 505431, 513 kcal/100 g, Mars Chocolate North America LLC), `match_uncertain: false` — and **no
warning on the row, correctly**: `overlap("Snickers bar", "SNICKERS, BAR, PUMPKIN")` is `1.0000`,
because that match is right. The *CARAMELLO* symptom did not reproduce live in my one sample. That
is not a reason to doubt the fix; it is a reason not to test this one live at all. What the model
returns for a brand name is a coin toss (Agent 1 saw it differ between two runs of the same
sentence), so the deterministic check above is the one that means anything.
Screenshot `V-A1-live-snickers.png`.

### A2 — every `Select` has an accessible name at tablet and desktop width — **HOLDS**

`frontend/src/components/ui/Controls.tsx:102` adds `aria-label={label ?? placeholder}` to the
desktop `<select>`. On the AI review screen (two "Which food" pickers and the "Meal" picker):

| viewport | visible `<select>`s | accessible names | Playwright ARIA snapshot |
|---|---|---|---|
| 768 | 3 | `Which food`, `Which food`, `Meal` (all from `aria-label`) | `- combobox "Which food"` ×2, `- combobox "Meal"` — **0 bare comboboxes** |
| 1440 | 3 | same | same — **0 bare** |
| 390 | 0 (sheet-picker buttons instead) | 3 buttons, each with an `id` and a matching `<label for>` | **0 nameless** button or combobox |

Agent 2's exact failing artefact — three `- combobox:` entries with nothing after the colon — is gone
at both widths, and 390 is unchanged. Screenshots `V-A2-review-768.png`, `V-A2-review-1440.png`,
`V-A2-review-390-a11y.png`.

The claim's word "every" checks out: there are only four `<Select>` call sites in the app
(`auth/onboarding`, `design-system`, and the two in `AiReviewList`) and all four pass a `label`, so
none falls through to the fallback.

Two small things the fix does not change, neither of which breaks the claim: the fallback name would
be the hard-coded, untranslated `'Select…'` (`Controls.tsx:27`), and `Field`'s `<label htmlFor={id}>`
still points at the `sm:hidden` mobile button at desktop width — an orphaned label beside a correctly
named control. `aria-label` wins for the accessible name, so the announcement is right; the dangling
`htmlFor` is cosmetic.

### A3 — closing the sheet returns focus to the opener — **HOLDS**

Keyboard only, no pointer anywhere:

- **Reaching the opener:** 24 Tab presses from the top of `/food-journal` — the figure Agent 2 quoted,
  confirmed.
- **(a) Escape:** `document.activeElement` afterwards is `<button>` *"Add with camera, voice or text /
  Photograph your meal, say it, or type it"*, i.e. the opener. `isBody = false`.
- **(b) A completed save:** Tab to the text box, type `two fried eggs`, Tab to "Find these foods",
  Enter, Tab to "Save to journal", Enter → `POST /ai/food-log/confirm` **201**; afterwards
  `document.activeElement` is again the opener button, `isBody = false`.

Agent 2's `document.body` result does not reproduce. Screenshots `V-A3-after-escape.png`,
`V-A3-after-save.png`.

The claim as written is therefore verified. I also went looking for the obvious way a restore like
this goes wrong — stealing focus from whatever opens next — and found it: pressing "Log manually
instead" hands over by closing the sheet and opening the manual search panel in the same tick, and
the restore wins over that panel's `autoFocus`. See **NEW-3**. And the hand-over itself turns out to
be broken for an unrelated, older reason: see **NEW-1**.

### A4 — each throttled AI route counts its own requests — **HOLDS** (and is narrower than the wording)

`routes/api.php` now carries `throttle:12,1,ai-analyze`, `throttle:30,1,ai-confirm` and
`throttle:10,1,ai-consent`. Laravel builds the key as `$prefix.$this->resolveRequestSignature($request)`
(`vendor/laravel/framework/.../ThrottleRequests.php:98`), so a third argument really is a separate
bucket.

**Driven with `curl` as `signoff-d`, exactly as briefed** (full log: `a4-out.txt`):

```
--- waiting 65 s for any open throttle window to decay
analyze#1   -> 422   {"message":"Send a photo, a voice recording, or a description of your meal."}
confirm#1..13 -> 422 (thirteen times)
analyze#2   -> 422   <- NOT 429
consent     -> 200   {"success":true,...,"consent_version":"1"}
--- waiting 65 s
brake analyze#1..12 -> 422
brake analyze#13    -> 429
```

Both halves of the claim hold: thirteen `/confirm` calls no longer poison `/analyze` or `/consent`,
and the brake on `/analyze` still bites at its own 13th request.

**The realistic trigger, also checked** (`a4b-out.txt`): twelve `POST /uploads/image` with no file
(422 each) followed by `/analyze` → **422**, `/consent` → reached the controller. Pushed further, the
21st `/uploads/image` → **429**, and with that bucket blown `/ai/food-log/analyze` and `/ai/consent`
were **still 422**, i.e. still reachable. The AI feature is now immune to unrelated activity.

The new test file `tests/Feature/Ai/ThrottleBucketsAreSeparateTest.php` (untracked, written as part of
this fix) also passes: **4 tests, 56 assertions, 2.2 s** on the in-memory sqlite connection `phpunit.xml`
defines
(`CACHE_STORE=array`, `DB_CONNECTION=sqlite`, `:memory:`), so running it touched neither
`gym_saas_signoff` nor the running app.

**Where the claim overreaches.** The brief's framing was "...and so did every other inline throttle in
`routes/api.php`. A third argument was added." A bucket name was added to the **three AI routes only**.
The other ~25 inline throttles in that file still share one unnamed bucket per member, and I proved it
in the same run: with the uploads bucket blown, `POST /social/posts` → **429** and
`POST /messages/start` → **429**, neither having been called at all. So Phase 11 is fixed; the
framework behaviour the code comment describes is still live everywhere else in the app. That is a
defensible scope decision for this phase — but if anyone reads `routes/api.php:380-404` as saying the
whole file was dealt with, they will be wrong.

### A5 — a 429 with no `code` now says what happened — **HOLDS** (for `/analyze`)

`page.route` injecting `429 {"message":"Too Many Attempts."}` on `/ai/food-log/analyze`. Dialog text,
read verbatim off the screen:

```
That did not work
That was a lot of requests at once. Wait about a minute and try again — nothing was saved.
Log manually instead
Try again
```

"Try again" **is** offered, "Log manually instead" **is** offered, and the old generic sentence
("Something went wrong reading your meal. Nothing was saved.") is gone. Screenshot `V-A5-bare-429.png`.
The mechanism is `aiFoodLog.ts:254` — a `response.status === 429` with no `data.code` is now reported
as `ai_limit_reached` with `reason: 'rate_limit'`, which is also what keeps the button (A6).

**Not fixed, and worth saying.** `toAiError` is only given the `tooFast` wording on the analyze path.
The other two call sites are unchanged:

- `AiFoodLogSheet.tsx:353` — a 429 on `/ai/food-log/confirm` still toasts *"Your meal could not be
  saved. Nothing was added to your journal."*, which does not say waiting would fix it.
- `AiFoodLogSheet.tsx:367` — accepting the consent notice still toasts *"We could not save your
  choice. Please try again."* for any failure, which is Agent 3's BUG 1 second half, untouched.

Both are much harder to hit now that the buckets are separate (that is the real fix), but the sentence
"it is now the only AI refusal that says what happened" is true of `/analyze` and not of its two
siblings.

### A6 — the per-minute refusal keeps "Try again" — **HOLDS**

`AiFoodLogSheet.tsx:584` now reads
`!offline && (err.code !== 'ai_limit_reached' || err.reason === 'rate_limit')`.

| injected on `/analyze` | message on screen | Try again | Log manually |
|---|---|---|---|
| `429 {code: ai_limit_reached, reason: rate_limit, ...}` | "That was a lot of requests at once. Please wait a moment and try again." | **present** | present |
| `429 {code: ai_limit_reached, reason: cap_reached, ...}` | "You have reached this month's AI budget. It resets next month." | **absent** | present |

Exactly the asymmetry claimed: the button is back where waiting helps and still gone where it does
not. Screenshots `V-A6-rate_limit.png`, `V-A6-cap_reached.png`.

### A7 — Cancel no longer claims the app failed — **HOLDS**, and the real timeout survived

`/ai/food-log/analyze` intercepted with a 14-second delay; "Cancel" pressed on the loading view with
the real mouse at its measured centre.

- On screen afterwards: the **chooser** — *"Add food / Nothing is saved until you check it / Take photo /
  Choose photo / Speak / Type it / Or describe your meal / Find these foods"*.
- **No error view.** `aiFood.error.title` is not on the page.
- **Nothing spinning** (`.animate-spin` count inside the dialog = 0).
- And it stays that way: I waited out the full 14 s so the abandoned response would have landed, and
  the error view still did not appear.

Screenshots `V-A7-loading-before-cancel.png`, `V-A7-after-cancel.png`.

**The 30-second give-up was not silenced** — the thing most likely to have been broken by this fix.
With the request held open and never fulfilled:

- at ~12 s: *"Looking at your meal / Working on it / Still going. You can cancel and log this meal by
  hand instead. / Cancel"*
- at ~30 s: *"That did not work / This is taking longer than it should. Nothing was saved — log this
  meal by hand and carry on. / Log manually instead / Try again"*, nothing spinning.

Screenshot `V-A7b-timeout-still-reported.png`. The `abortedByUsRef` flag is cleared at the top of each
`run()` and consumed in the `catch`, so a cancel cannot swallow the next run's genuine error either.

---

## PART B — ten spot-checks

**How I chose them.** I listed the thirteen candidate claims in the brief, shuffled them with a seeded
xorshift (`seed = 20261202`, script in the scratchpad) and took the first ten, so the choice is
reproducible and was not steered towards the easy ones. The three the draw left out were
*delete a row drops the total*, *edit a weight recomputes*, and *a double click produces one billed
call* — I did not substitute anything for them, and the dropped double-click test is the reason my
live-call count is 2 rather than 3.

| # | Spot-check | Result | Evidence |
|---|---|---|---|
| B1 | Typed `two fried eggs` end to end, live | **PASS (with a caveat)** | see below |
| B2 | "Which food" changes the match AND the calories, total follows | **PASS** | `V-B2-dropdown-changed.png` |
| B3 | Scrim tap / Escape during loading does not dismiss or lose the analysis | **PASS** | `V-B3-scrim-escape-survived.png` |
| B4 | Journal total = Σ (per-100 g × grams / 100), checked in MySQL | **PASS** | `V-B4-journal-total.png` |
| B5 | Outage vs "nothing matched" read differently | **PASS** | `V-B5-dbunavailable-true/false.png` |
| B6 | Isolation: another member's journal and AI usage rows | **PASS** | `iso-out.txt` |
| B7 | Spanish and French, no raw `aiFood.*` keys | **PASS** | `V-B7-{es,fr}-{chooser,review}.png` |
| B8 | AI entry point absent when the feature is off | **NOT VERIFIABLE BY ME** — proxy test passed | `V-B8-status-unavailable-entry-absent.png` |
| B9 | No console errors across the AI flow | **PASS** | below |
| B10 | A burst of taps on Save writes one row | **PASS** | `V-B10-save-burst.png` |

**B1 — live typed logging.** One live call, 6.6 s to the painted review screen. The top match was
`173423 "Egg, whole, cooked, fried"` at **196.000 kcal/100 g**, with the USDA credit line on the row,
and the on-screen figure equalled per-100 g × grams/100 exactly. **The caveat:** `grams_estimate` came
back as **100 g**, not the 92 g Agent 1 recorded, so the row read **196 kcal**, not 180.3. The gram
estimate is model output and is not reproducible; the USDA id, the per-100 g figure and the arithmetic
are the parts that are, and all three held. Agent 1's "92 g → 180.3 kcal" should be read as one
sample, not as the expected result. Screenshot `V-B1-live-two-fried-eggs.png`.

**B2.** Real pointer press on the native `<select>`, then ArrowDown + Enter (the same technique
Agent 1 used; a native option list is drawn by the browser and cannot honestly be clicked). Chosen
food moved *Chicken breast, roll, oven-roasted* → *Chicken breast, oven-roasted, fat-free, sliced*;
the row moved **201 → 118.5 kcal** (79 kcal/100 g × 150 g ✓); the total moved **331 → 249**.

**B3.** With `/analyze` held 12 s: a press at (24, 450) squarely on the scrim, then Escape — the
`[role="dialog"]` survived both, the analysis still arrived at the review screen, and exactly **one**
`/analyze` request was issued.

**B4 — the arithmetic, against the database rather than the screen.** All three rows `signoff-d` now
has, joined to `usda_foods`:

| entry | servings | stored kcal | usda per-100 g | expected |
|---|---|---|---|---|
| 55 | 9.00 | 1764.00 | 196.000 (fdc 173423) | 1764.00 |
| 56 | 0.92 | 180.32 | 196.000 | 180.32 |
| 57 | 1.00 | 196.00 | 196.000 | 196.00 |

DB sum for 2026-12-02: **2140.32 kcal / 148.62 P / 9.06 C / 162.05 F**. The journal's own daily
summary on screen: **2,140 kcal / 149 g P / 9 g C / 162 g F**, and "Meal 1 — 3 items · 2140 kcal".
Exact to the rounding. (Protein, carbs and fat tie out per-row against `usda_foods` too.)

**B5.** `food_database_unavailable: true` with unmatched rows → outage banner **plus** per-row
*"…so this one was never looked up"* **plus** per-row "Try again" and "Search for this food" (2 of
each, one per row). The same draft with `false` → **no** banner, rows read *"Nothing in the food
database matched this. Search for it below, or remove it."*, **zero** "Try again" buttons, Search
offered. The two genuinely read differently.

**B6 — isolation, with my own bearer token only.** Every probe refused, nothing leaked:

- `GET /food-log?date=2026-12-02` → 200, `user_id` 8 only; 0 occurrences of another member's private
  custom food.
- `PUT /food-log/{22,29,49,52,54}` `servings=9` → **403** `Unauthorized.` on all five.
  `PUT /food-log/{99999,123456}` → **404**. `DELETE /food-log/{29,54}` → **403**.
- `POST /ai/food-log/confirm` with `meal_slot_id` 1, 13, 19, 25, 29 (other members') → **403** on all
  five, nothing written.
- `POST /ai/food-log/confirm` with `food_item_id` 15 and 27 (other members' private custom foods) into
  **my own** slot → **422** *"That food is not available to your account."*
- AI usage rows: there is no member-facing route that reads `ai_usage_logs` by id (checked
  `routes/api.php`), and the admin surfaces refuse — `GET /admin/ai-usage` and
  `GET /admin/ai-usage?user_id=7` → **403 `admin_required`**, `GET /admin/users/7` and `/admin/users`
  → **403 Super admin access required**, `POST /admin/users/8/ai-features` → **403**.
- `GET /food/search?q=Victim Secret Shake` and `?q=Poisoned Food` → 200 with **0** hits;
  `GET /food/custom` → empty. `PUT /meal-slots/{25,1}` → **403**.

**B7.** Switched language from Settings with the real mouse, waiting for the `PUT /auth/user` and for
`documentElement.lang` to actually be the chosen one (the committed harness documents a real race
here; I also let the page settle 6 s first, which avoided Agent 2's BUG 1/2 entirely). Both `es` and
`fr`: chooser and review screen fully translated (*"Añadir comida" / "Buscar estos alimentos" /
"Revisa antes de guardar" / "Qué alimento"*; *"Ajouter un aliment" / "Vérifiez avant d'enregistrer" /
"Quel aliment"*), **no** raw `aiFood.*`/`settings.*`/`common.*` key anywhere, and no leftover English
interface string. Account left in English. One cosmetic thing both of my runs show and Agent 2's scan
would not have caught: the `Select` placeholder `"Select…"` (`Controls.tsx:27`) is hard-coded English
and appears in the markup of every picker in every language. It is the disabled first option, so it is
only *visible* when nothing is chosen yet — but it is also now the `aria-label` fallback.

**B8 — the one I could not do honestly.** Checking that a member with `ai_features_enabled = 0` sees
no AI entry point needs an account with the flag off. `signoff-off` is another agent's and its state
is evidence; flipping the flag on my own account means changing a per-user AI setting on a shared
database mid-pass; and the global `ai_enabled` switch is explicitly off limits. There is no honest way
for me to do the real thing, so **I record it as not verified by me.** What I did instead, and label
as a proxy: intercept `GET /api/ai/status` so it answers
`{available:false, reason:"ai_not_enabled_for_user", consent_required:false}` and load the journal —
the entry point "Add with camera, voice or text" is **absent** from the page, not present-but-broken.
That exercises the same conditional the real flag reaches, and nothing more. Agent 3's T7.8 on the
real account stands unchallenged by me.

**B9.** Across a clean flow (journal → chooser → type → review → close) the only console messages were
`[Fast Refresh] rebuilding`, `[Fast Refresh] done`, the React DevTools notice and `[HMR] connected`.
**Zero** error-level messages and zero page errors — also zero across the A1/A2 and the live runs. The
only `error`s I saw anywhere in the pass were Chromium's own "Failed to load resource: 429" lines
during the A5/A6 runs, which are my injected failures, not the app's.

**B10.** Seven presses on "Save to journal" 35 ms apart at one measured point → exactly **one**
`POST /ai/food-log/confirm`, status **201**, one new `food_log_entries` row.

---

## PART C — the preparation control

**Still true, confirmed three ways.** `grep -rni "preparation" frontend/src` returns **nothing** —
not a component, not a type, not a locale key — while `FoodAnalyzer.php:277` still emits
`'preparation' => …` under the comment *"Passed through so the review screen could show it"*. My
canned drafts carried `preparation: "grilled"`, `"cooked"` and `"fried"` and the review screen showed
none of them: each row renders a label, an optional warning, "Which food", "Weight", the calories, the
macros and the USDA credit, and nothing else. The only escape from a wrong raw/cooked choice is
"Search for this food", and the three offered alternatives are usually the same preparation family
(my live `fried eggs` row offered fried / omelet / poached — which happens to be a good spread; the
chicken row offered three roasted entries and nothing raw).

**My opinion, for a test-site handover to a non-technical client.** I would ship it, and I would not
pretend it was finished. The exposure is real but bounded: calories never come from the model, the
screen's whole premise is "check before saving", the backend already *uses* preparation to steer the
lookup so the common phrasings ("fried eggs", "grilled chicken") land on the right entry without the
member doing anything, and the `<= 0.5` fix now catches a good share of the preparation mismatches
that do slip through — "scrambled eggs" answered by "Egg, whole, cooked, hard-boiled" scores exactly
0.5 and is flagged today where it was silent yesterday. Against that, a wrong preparation is a ~39%
calorie error on that row (119 vs 165 for chicken), it is invisible rather than wrong-looking, and a
member cannot correct it directly — which makes it the one thing on that screen the "you check
everything before it is saved" promise does not actually cover. For a test site, with Kelvin and a
handful of testers, that is an acceptable known gap. Two conditions, though. First, **fix the comment
at `FoodAnalyzer.php:277` in the same breath as deciding this**: it says the review screen shows the
preparation, it does not, and a stale comment is how the next person concludes the work was done.
Second, it belongs on the written list of what this feature does not do yet, in Kelvin's words, not
buried in a test report — because the one sentence that must not be said to him is that the member
can correct everything the AI got wrong.

---

## Findings of my own

### NEW-1 — "Log manually instead" usually does nothing at all

Every error view in this feature offers "Log manually instead" as the guaranteed way forward, and all
three earlier reports record it as present (Agent 3's T10 table has a "Manual: yes" column on eleven
rows). It is present. It just does not do anything most of the time.

`frontend/src/app/food-journal/page.tsx:777` wires it to
`onLogManually={() => setShowAddFood(meals[0]?.slot_id ?? null)}`, and the manual food-search panel is
rendered at `:600` as `{showAddFood === id ? … }` **inside** the `{isExpanded && (…)}` block that
opens at `:557` (`isExpanded` is computed at `:534`). Nothing in the hand-over calls `setExpanded`.
So unless the member had already expanded Meal 1 by hand before opening the AI sheet — and the
journal loads with every slot collapsed — pressing "Log manually instead" closes the sheet and
returns them to an unchanged food journal with no search box, no focus move and no message.

Reproduced with the real mouse, both ways: inject a `500` on `/analyze`, type a meal, press "Log
manually instead".

- **Meal 1 collapsed (how the journal loads):** the sheet closes, **zero** elements matching the
  manual search input are on the page, and the screen is the plain journal. Screenshots
  `V-A3-logmanually-handover.png`, `V-NEW-logmanually-collapsed.png`.
- **Meal 1 expanded by hand first:** the search panel **does** appear (1 search input).
  Screenshot `V-NEW-logmanually-expanded.png`.

This is **not** caused by any of the seven fixes — it predates them — but it is the fallback that
every refusal path in Phase 11 depends on, and it is the one nobody actually pressed. Severity in my
view: **MEDIUM**. A member who hits a limit or an outage is told "log it manually instead", presses
the button, and is returned to a page that looks exactly as it did.

### NEW-2 — the throttle fix stops at the AI routes

Covered under A4. `/social/posts` and `/messages/start` answer **429** off the back of twenty
`/uploads/image` calls. Phase 11 is immune; the rest of the app has the bug the new comment describes.
Out of scope for this phase, but someone should decide that deliberately rather than inherit it.

### NEW-3 — the A3 focus restore steals focus from the manual search box

A side effect of the fix I was asked to verify, found by pushing on it rather than by running the
test as written. With Meal 1 already expanded so that "Log manually instead" has something to show,
the hand-over closes the sheet and mounts the manual food-search `<input autoFocus>`
(`food-journal/page.tsx:605`) in the same tick. `Sheet.tsx`'s new close branch then calls
`opener.focus({ preventScroll: true })`, and it wins: `document.activeElement` afterwards is the
**"Add with camera, voice or text" button**, not the search box that just opened and asked for focus.
Measured, not inferred — `{"tag":"button","text":"Add with camera, voice or text…"}` with a visible,
empty, unfocused search field below it.

What I could not do is run the pre-fix build to prove the contrast, because I am not permitted to
modify application files. From the diff, the old effect did nothing at all on close
(`if (open) panelRef.current?.focus()`), so the input's own `autoFocus` would have been left alone —
which makes this most likely a small regression rather than a pre-existing quirk. Treat that last
sentence as a reading of the diff, not as something I observed.

Severity: **LOW**, and only for keyboard and screen-reader users — a sighted mouse user sees the
search box and clicks it. But it is the exact failure mode a focus-restoring effect is expected to
be checked against, and the restore should be skipped when the close is a hand-over to another view.
Screenshot `V-NEW-logmanually-expanded.png`.

### Already-known things I saw again, for completeness

- The review screen's Date field reads `12/02/2026` for 2 December 2026 — the documented, unfixed
  date-localisation gap. Visible in every `V-A1-*` and `V-A2-*` screenshot.
- The `Select` placeholder `"Select…"` is hard-coded English (B7 above).

---

## What I did not verify, and why

1. **The AI flag genuinely off on a real account** (B8). Not possible without an account I was told not
   to use or a setting I was told not to change. Proxy test only.
2. **Snap and Say.** No fixture path was given to me and none of the seven claims touches the photo or
   voice entry points. Agent 2 covered them; I did not re-run them, so my A7 (cancel) and B3
   (scrim/Escape) results are from the Type path only, as were Agent 3's. Those paths reach `run()`
   from a file `change` event and from `recorder.onstop`; the `abortedByUsRef` fix is in `run()` itself
   and so is shared, but I did not exercise either entry point.
3. **A real `429` from the live provider**, as opposed to Laravel's own and my injected ones.
4. **Mobile widths for A3, A5, A6, A7 and most of Part B.** A2 was checked at 390/768/1440; the rest ran
   at 1440×900.
5. **A real screen reader.** A2 is computed accessible names and Playwright's ARIA snapshot. No NVDA,
   JAWS or VoiceOver was run, so announcement order is unverified.
6. **How often the model returns a half-overlap match in the wild.** My live sample is n=1 per phrase.
   The threshold change is proven deterministically; its real-world hit rate is not measurable at this
   budget.
7. **Anything behind the admin account**, which the brief forbids me.

---

## Data I left behind on `gym_saas_signoff`

All of it on `signoff-d` (user 8), none of it touching another agent's evidence:

| Table | Rows | Why |
|---|---|---|
| `ai_usage_logs` | **24, 25** | my two live OpenAI calls |
| `food_log_entries` | **55** | A3's keyboard-only save — and I then set its `servings` to **9.00** (1764 kcal) with a `PUT /food-log/55` during the isolation probes. That one was my *own* row, so it correctly returned 200; the figure in the journal is therefore a test artefact, not a bug |
| `food_log_entries` | **56** | B10's seven-tap burst (one row, which is the result) |
| `food_log_entries` | **57** | B1's live `two fried eggs`, saved so B4 could check it against `usda_foods` |
| `food_items` | **28** | `Egg, whole, cooked, fried`, external id 173423 — a shared USDA row, created by the first save |
| `users` (id 8) | `ai_consent_at` refreshed to 07:10:08, version `1` | the A4 step that must not be a 429 is `POST /ai/consent`; it answered 200 and re-recorded consent |
| `users` (id 8) | `locale` | set to `es`, then `fr`, then back to **`en`** by B7 |

No global AI setting was touched. No other account was signed into or modified. No file in the repo
was changed except this report and the `V-*` screenshots beside it — and note that
`.gitignore` now un-ignores `deliverables/test-reports/phase-11/signoff-*.md`, so **this file will
appear in `git status` as untracked and is committable to a public repository**. That is deliberate per
the `.gitignore` comment; I mention it only because the screenshots next to it are not tracked and the
distinction is easy to miss.
