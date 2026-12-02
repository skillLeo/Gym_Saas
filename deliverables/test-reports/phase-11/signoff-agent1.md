# Phase 11 sign-off — Agent 1 (desktop tester)

Branch `phase-11-ai` at `e1f5ad1`. Database `gym_saas_signoff` on 127.0.0.1:3307
(8,262 USDA foods / 14,636 portions). API 127.0.0.1:8001, app localhost:3000.
Account: `signoff-a@example.test` only. Viewport 1440x900, headless Chromium
driven with real `page.mouse` / `page.keyboard` through the committed
`tests/browser/phase11/harness.mjs` `mouseClick` (which re-measures and checks
`elementFromPoint` before every press). No `locator.click()`, no `page.fill()`,
no state injection, no API calls used to set up UI state.

**Live OpenAI calls made: 6** (budget was 10). Independently confirmed by the
server-side ledger: `ai_usage_logs` rows 10–15, all `user_id = 4`, all
`food_analyze_text`, all `status = ok`. Spaced ≥20 s apart; no 429 was hit.
`AI_TEMPERATURE` was not touched. Everything else was driven with `page.route`
interception of `/ai/food-log/analyze` against canned drafts, so only the
response body was fabricated — the row, its controls, `/food/search` and every
calorie recalculation are the real app.

Screenshots: `deliverables/test-reports/phase-11/signoff-screenshots/`.

One setup step was needed before any test could run: `signoff-a` had never
completed onboarding, so every route bounced to `/auth/onboarding`. I walked
the four onboarding steps with the real mouse and keyboard (185 lb / 70 in /
age 34, first goal selected). That is itself a Phase 1–10 regression data point
and is recorded under T15.

---

## Results

| ID | Test | Steps | Expected | Actual | Verdict | Screenshot |
|----|------|-------|----------|--------|---------|------------|
| T1.1 | Typed: `two fried eggs` | Journal → "Add with camera, voice or text" → type → "Find these foods" | Review screen names the food, the weight, the calories, credits USDA; calories = USDA per-100 g × grams/100 | Row "Fried eggs"; **Which food** = `Egg, whole, cooked, fried · generic`; **Weight** = `92 g`; **180.3 kcal**, P 12.5 / C 0.8 / F 13.7; "Nutrition from USDA FoodData Central" under the row; **Total 180 kcal**. DB `usda_foods.fdc_id=173423` = 196.000 kcal/100 g → 196 × 0.92 = **180.32 → 180.3** ✓ | **PASS** | `T1-two-fried-eggs.png` |
| T1.2 | Alternatives offered for the eggs row | Read the dropdown | Three distinct USDA rows | `Egg, whole, cooked, fried` (196) · `…omelet` (154) · `…poached` (143) — all three verified against `usda_foods` | **PASS** | `T1-two-fried-eggs.png` |
| T1.3 | Typed: `a Snickers bar` — **does the row warn?** | As above | Warning `Not sure about this one — check it` on the row | **Run 1:** `confidence=low`, `match_uncertain=false`, matched `Candies, CARAMELLO Candy Bar` → **warning shown** (via the `confidence === 'low'` arm). **Run 2:** `confidence=medium`, `match_uncertain=false`, same match → **no warning at all**; the row reads `Candies, CARAMELLO Candy Bar · generic`, 52 g, 240.2 kcal, presented as certain | **FAIL (run 2)** — see BUG-1 | `T1-snickers-warning.png`, `T1-snickers-warning-run2.png` |
| T1.4 | Typed: `three slices of zorblax fruit` — **the important one** | As above | Warning still appears even though `match_uncertain` is false, because the UI ORs it with `confidence === 'low'` | **Run 1:** `confidence=low`, `match_uncertain=false`, matched `Chayote, fruit, raw`, 45 g, 8.6 kcal — **the orange "Not sure about this one — check it" line is on screen**, directly under the label. **Run 2:** the model returned no food at all and the sheet showed "No food found" with Save disabled. Both outcomes are safe; the silent-chayote scenario did **not** occur | **PASS** | `T1-zorblax-warning.png`, `T1-zorblax-warning-run2.png` |
| T1.5 | No calorie number anywhere comes from the AI | Inspect the `/analyze` payload for all 6 live calls and the screen | Every figure traceable to a USDA row | Draft item keys are exactly `label, quantity_estimate, unit, grams_estimate, confidence, preparation, match_uncertain, usda_matches` — **no calorie/macro field at the item level**. Every number lives inside `usda_matches[]`. All nine distinct `external_food_id`s returned across the session were read back from `usda_foods` and matched to 3 d.p.: 173423/196, 172185/154, 172186/143, 167975/462, 168759/493, 168770/494, 170402/19, 168816/173, 169108/97. `nutrition_for_estimate` is in every case per-100 g × grams/100 | **PASS** | payload in scratchpad `t1-log.json` |
| T4.1 | Review screen lists one row per detected food | `150 g grilled chicken breast and 100 g of white rice` | 2 rows | 2 rows: `Grilled chicken breast` 150 g 247.5 kcal, `White rice` 100 g 130 kcal; Total 378 kcal | **PASS** | `T4-review-initial.png` |
| T4.2 | USDA credit line | Read each row | Present on every row with a chosen food | Present on both rows, and on every review screen seen in this pass | **PASS** | `T4-review-initial.png` |
| T4.3 | Dropdown alternatives are de-duplicated | Read `<option>` text for both rows | No repeats | Chicken: `…breast, meat only, cooked, roasted` / `Chicken breast, roll, oven-roasted` / `Chicken breast, oven-roasted, fat-free, sliced`. Rice: `long-grain, regular, enriched, cooked` / `glutinous, unenriched, cooked` / `medium-grain, enriched, cooked`. All distinct. (The two rice entries share 130 kcal/100 g but are genuinely different `fdc_id`s, not duplicates) | **PASS** | `T4-review-initial.png` |
| T4.4 | **Which food** dropdown changes the match and the calories | Real pointer press on the `<select>`, then ArrowDown + Enter | Selection and calories move; total follows | `0 → 1`; **247.5 → 201 kcal**; Total **378 → 331**. Pressing ArrowUp put it back to index 0 | **PASS** | `T4-dropdown-changed.png` |
| T4.5 | Editing the quantity | Press the Weight field, Ctrl+A, type `200` | Field takes it; calories recompute | `150 → 200` g; **247.5 → 330 kcal** (165 × 2.00 = 330 ✓) | **PASS** | `T4-quantity-edited.png` |
| T4.6 | Deleting a row | Press the bin (`aria-label="Remove this item"`) on the rice row | Row goes, total drops | 2 → 1 rows; Total **460 → 330 kcal** | **PASS** | `T4-row-deleted.png` |
| T4.7 | "Not sure about this one" warning | Canned draft, `confidence: low` + `match_uncertain: true` | Warning shown | Shown | **PASS** | `T4-warning-shown.png` |
| T4.8 | …and it clears once the member corrects the match | Change the dropdown on that row | Warning goes, calories move | Warning gone; 196 → 154 kcal | **PASS** | `T4-warning-cleared.png` |
| T4.9 | "Try again" (food database unreachable) | Canned draft, `food_database_unavailable: true`, empty `usda_matches` | Row says the lookup never happened and offers Try again **and** Search | Row shows "The food database could not be reached, so this one was never looked up…" with **Try again** and **Search for this food** side by side | **PASS** | `T4-try-again-offered.png` |
| T4.10 | "Try again" actually re-runs the lookup | Press Try again | Row fills from `/food/search` | Row filled with `Bread, whole-wheat, commercially prepared, toasted` / `Bread, wheat, toasted` / `Bread, wheat, sprouted, toasted` → **183.6 kcal** at 60 g (DB 172689 = 306 kcal/100 g; 306 × 0.6 = 183.6 ✓) | **PASS** | `T4-try-again-result.png` |
| T4.11 | "Search for this food" (database answered, nothing matched) | Canned draft, `food_database_unavailable: false`, empty matches | Says nothing matched; offers Search only, **no** Try again | "Nothing in the food database matched this. Search for it below, or remove it." Search offered; Try again correctly absent | **PASS** | `T4-no-match.png` |
| T4.12 | Searching and picking a food fills the row | Type `banana`, press a result | Row gets the food and its calories | `Bananas, raw` → **106.8 kcal** at 120 g (DB 173944 = 89 kcal/100 g; 89 × 1.2 = 106.8 ✓) | **PASS** | `T4-search-results.png`, `T4-search-picked.png` |
| T4.13 | Raw/cooked preparation field | Look for it on the review screen | A control the member can set | **There is no preparation control on the review screen.** `preparation` is produced by the model and sent back in the payload (`fried`, `grilled`, `cooked`, `raw`, `toasted` all observed) and it does steer the USDA lookup correctly — but it is never rendered and cannot be edited. See BUG-3 | **FAIL (absent)** | `T4-review-initial.png` |
| T5.1 | Confirm a meal | Save the one remaining row (chicken, 200 g) to Meal 1, 2 Dec 2026 | Sheet closes, meal saved | `/ai/food-log/confirm` → 201; sheet closed; toast "Added to your journal." | **PASS** | `T5-before-save.png` |
| T5.2 | Journal totals | Reload `/food-journal` | Totals match the saved row | Daily summary **330 / 2,000 kcal**, "1670 kcal remaining", Protein **62 g**, Carbs **0 g**, Fat **7 g**; Meal 1 "1 item · 330 kcal" | **PASS** | `T5-journal-totals.png` |
| T5.3 | **The arithmetic, checked against the database** | `select … from food_log_entries join food_items join usda_foods` | Journal total = Σ (per-100 g × grams / 100) | Stored entry: `food_log_entries.id=22`, `food_item_id=11` (`external_food_id` 171477), `servings=2.00` × `serving_weight_grams=100` = **200 g**. `usda_foods.fdc_id=171477` = **165.000** kcal / **31.020** P / **0.000** C / **3.570** F per 100 g. Expected 165 × 200/100 = **330.00**, stored **330.00**; protein 62.04 / 62.04; fat 7.14 / 7.14; carbs 0 / 0. Journal daily total 330 kcal = the single row. Exact | **PASS** | `T5-journal-totals.png` |
| T15.1 | Signup | `/auth/register`, throwaway address, real typing | Account created | `throwaway-1796190248134@example.test` → `/auth/verify-email` | works | `T15-signup.png` |
| T15.2 | Login | Form sign-in | Lands in the app | → `/dashboard` | works | — |
| T15.3 | Food journal manual search | Expand Snack 1 → "Add Food" → type `broccoli` | USDA results | 7+ results listed with per-100 g macros (`Broccoli, raw` 34 kcal, `Broccoli, stalks, raw` 28, `Broccoli, chinese, raw` 26 …). The page's USDA credit line sits below the results and was off-screen in the capture, so I did not confirm it here — it was confirmed on every AI review screen | works | `T15-manual-search.png` |
| T15.4 | Custom food | `/food-journal/custom-food` | Form renders and takes input | 11 fields, name typed and accepted | works | `T15-custom-food.png` |
| T15.5 | Water logging | Press "+ Add 8oz" | Counter moves | 0oz → 8oz on screen (persistence across a reload was not re-checked) | works | `T15-water.png` |
| T15.6 | Fitness log | `/fitness` | Page renders | Renders, no runtime error | works | `T15-fitness.png` |
| T15.7 | Feed | `/social` and `/vibe-thread` | Pages render | Both render | works | `T15-feed.png` |
| T15.8 | Messages | `/messages` | Page renders | Renders | works | `T15-messages.png` |
| T15.9 | Calendar | `/calendar` | Page renders | Renders | works | `T15-calendar.png` |
| T15.10 | Recipes | `/recipes` | Page renders | Renders | works | `T15-recipes.png` |
| T15.11 | Stripe **test-mode** checkout | `/membership` → look for a purchase control | Reach Stripe Elements / Checkout in test mode | **Could not be tested.** The page honestly reports "No plans available yet — Nothing can be purchased until the subscription plans are linked to Stripe. An admin needs to run the plan sync on the server." Confirmed in the DB: all three `subscription_plans` rows have `stripe_price_id = NULL`. `.env` is `pk_test` / `sk_test`, so the mode is right; there is simply nothing to buy. No card number was entered anywhere | **BLOCKED** — see BUG-4 | `T15-membership.png` |
| T15.12 | Admin pages | `/admin/users` as `signoff-a` | A member must not get in | Redirected to `/dashboard`; no admin content rendered | works (as a refusal) | `T15-admin-as-member.png` |
| T15.13 | Admin pages **as an admin** | — | — | **NOT TESTED** — the brief forbids me the admin account | not tested | — |
| T16.1 | Time to first result, typed logging | Press "Find these foods" → review screen painted | — | Six live measurements: **5,003 / 4,960 / 6,496 ms** (±1.5 s polling granularity) and **4,293 / 5,670 / 4,425 ms** (100 ms polling). Browser request→response: **3,784 / 5,164 / 3,915 ms**. Server-recorded provider latency for the same six calls: **3,239 / 3,564 / 4,090 / 2,953 / 4,296 / 3,152 ms**. Response→review painted: **79 ms** | **PASS** | — |
| T16.2 | Was the first call of the session the slowest? | Compare | The caller measured 3.3–12.1 s with the first call slowest | **Not reproduced here.** My first call was 5,003 ms and the slowest was the third (6,496 ms). Nothing approached 12 s. Spread was 2,953–4,296 ms at the provider | note | — |
| T16.3 | Other steps | Measure | — | Sign-in form → dashboard **7,870 ms**; food journal load → AI entry point visible **5,880 ms**; press entry point → text box on screen **595 ms**. The two multi-second ones are the Next.js dev server compiling routes on first visit, not Phase 11 | note | — |

---

## Bugs

### BUG-1 — HIGH — A wrong branded match can be presented with no warning at all
A two-word label that shares exactly one word with its match scores an overlap
of **exactly 0.500**, and `FoodAnalyzer` sets `match_uncertain` with
`overlap(...) < 0.5` — strictly less than — so it is never raised. When the
model also returns `confidence: medium` rather than `low`, the review screen's
`(confidence === 'low' || uncertain)` test is false both ways and **nothing
warns the member**.

Observed live, run 2 of `a Snickers bar`: `confidence: "medium"`,
`match_uncertain: false`, top match `Candies, CARAMELLO Candy Bar`
(`fdc_id` 167975, 462 kcal/100 g), row rendered as `Candies, CARAMELLO Candy
Bar · generic`, 52 g, **240.2 kcal**, with no caution anywhere. Run 1 of the
same phrase returned `confidence: low` and *did* warn — so this is a coin toss
on model output, not a stable pass.

Reproduce without spending an AI call:
```
php -r "require 'vendor/autoload.php'; \$a=require 'bootstrap/app.php';
\$a->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
\$u=\$a->make(App\Services\UsdaFoodData::class);
var_dump(\$u->overlap('Snickers bar','Candies, CARAMELLO Candy Bar'));"
```
→ `float(0.5)`. Same for `Mars bar` vs `Candies, MOUNDS Candy Bar`,
`protein shake` vs `Beverages, chocolate shake`, `zorblax fruit` vs
`Chayote, fruit, raw` — all 0.500, all `match_uncertain: false`.

Why it matters: a member types a brand, gets a *different* brand's candy bar
with a plausible calorie number and no indication that anything is uncertain.
The code's own comment calls this "the most expensive thing this feature can
produce". Note the caller's API-level expectation for this case
(`match_uncertain: true`, matched `Candies, milk chocolate coated peanuts`
— which does exist in the DB as `fdc_id` 168001, 519 kcal/100 g) did **not**
reproduce in either of my two runs.

Triage suggestion (not applied — I did not fix anything): the threshold being
`< 0.5` rather than `<= 0.5` is the whole of it for two-word labels.

Screenshots: `T1-snickers-warning-run2.png` (no warning),
`T1-snickers-warning.png` (warning, same match, earlier run).

### BUG-2 — LOW — The zorblax case is safe, but only by luck of `confidence`
`three slices of zorblax fruit` → `Chayote, fruit, raw` with
`match_uncertain: false` (overlap exactly 0.500 again, same cause as BUG-1).
The warning appears **only** because the model happened to return
`confidence: low`. The flagged scenario in the brief — a member silently
logging chayote — is one `confidence: medium` away. Recording it separately
because the test as written **passes** and the underlying exposure is BUG-1.
Screenshot `T1-zorblax-warning.png`.

### BUG-3 — MEDIUM — The preparation the model chose is invisible and uneditable
`FoodAnalyzer` returns `preparation` per item (`fried`, `grilled`, `cooked`,
`raw`, `toasted` all seen) and the comment beside it says it is "passed through
so the review screen could show it". The review screen does not show it, and
there is no control to change it. Preparation is the single largest systematic
error in this feature (raw chicken 119 vs roasted 165 per the service's own
note), and a member who sees a wrong raw/cooked choice can only escape through
"Search for this food" — the three offered alternatives are usually the same
preparation family. Confirmed by `grep -rni "prepar" frontend/src` (no hits in
the AI components) and by reading the rendered text of six review screens.

### BUG-4 — MEDIUM (handoff/environment) — The delivered database cannot take a payment
All three `subscription_plans` rows in `gym_saas_signoff` have
`stripe_price_id = NULL`, so `/membership` correctly refuses to sell anything.
The page's honest empty state is good behaviour and not the bug; the bug is
that the two SQL deliverables the no-SSH test host will be built from ship
plans with no Stripe price ids, so **checkout cannot be exercised on the test
host at all** until someone runs the plan sync. Worth deciding before handoff
whether that sync is part of the deliverable. Screenshot `T15-membership.png`.

### BUG-5 — LOW — Dates render US-style on an otherwise en-GB interface
The review screen's Date field reads `12/02/2026` for 2 December 2026, while
the journal header a few pixels away reads "2 December 2026". Visible in
`T1-zorblax-warning.png` and `T1-snickers-warning.png`. This is the
date-localization gap already documented as known and not fixed; noting it only
because it is on the Phase 11 screen.

---

## Not tested, and why

- **Admin pages signed in as an admin.** The brief explicitly forbids the admin
  account. I verified only the negative — that a member is bounced out of
  `/admin/users`. Someone with the admin account still needs to smoke the admin
  screens.
- **Stripe test-mode checkout.** Blocked by BUG-4: no `stripe_price_id` on any
  plan, so no purchase control is rendered to press. No card number was entered.
  Re-run after a plan sync.
- **Snap (photo) and Say (voice).** Not in my assignment; no photo or audio
  fixture path was given to me and I made no attempt.
- **Spanish / French review screens.** Not in my assignment (another agent has
  the `T12*` screenshots in the same folder).
- **The `match_uncertain: true` branch against a live model.** I could only
  reach `match_uncertain: true` with a canned draft (T4.7); none of my six live
  calls produced one, for the overlap reason in BUG-1. The UI handling of it is
  proven; what the model does to trigger it is not.
- **Repeat sampling beyond n=2.** `confidence` and `match_uncertain` are model
  output and I saw them differ between two runs of the *same* sentence. Two
  samples establish that the warning is not deterministic; they do not establish
  how often it is missing. A larger sample would cost live calls I was not
  budgeted for.
- **Phase 1–10 pages beyond "does it render and respond".** T15 was a smoke
  test by instruction. Fitness, feed, messages, calendar and recipes were loaded
  and checked for runtime errors and expected headings only — no workflow inside
  them was completed. No console errors and no 5xx responses were seen on any of
  them.

## Notes for whoever verifies this

- Live-call accounting is checkable independently:
  `select * from ai_usage_logs where user_id = 4` → exactly six rows, ids 10–15.
- Raw payloads, DOM reads and timings are in the scratchpad at
  `C:\Users\SAIFUR~1\AppData\Local\Temp\claude\499704ac754254a4\0eb672ba-bd39-4433-a982-7b480825fa5d\scratchpad\agent1\`
  (`t1-log.json`, `t4-log.json`, `t4-canned.json`, `t15-log.json`,
  `t1-repeat.json`) along with the five driver scripts. Nothing was written into
  the repo except this report and the screenshots.
- `signoff-a` now has one saved food-journal entry (chicken breast 200 g, Meal 1,
  2 Dec 2026) and 8 oz of water logged, both created by these tests.
- No commits, no migrations, no `.env` edits, no server restarts. I edited no
  source file.
- **The working tree was not clean while I tested.** `app/Services/Ai/AiGate.php`
  and `tests/Feature/Ai/AiGroundworkTest.php` were already modified (uncommitted)
  when I started — timestamped 10:32, four minutes before my first live
  screenshot — so every run above was against `e1f5ad1` *plus* that change. The
  change is `remainingBudgetUsd()` returning `null` instead of `0.0` for an
  uncapped budget; its own docblock states the method has no callers, and it is
  not on the `/analyze` or `/confirm` path, so I do not believe it affects any
  result here. Flagging it so the verifier is comparing against the same tree.
- `deliverables/test-reports/phase-11/*` is gitignored (`.gitignore:86`), so this
  report and the screenshots will not appear in `git status`.
