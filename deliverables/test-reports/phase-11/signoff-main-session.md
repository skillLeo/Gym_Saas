# Phase 11 sign-off — what the main session verified directly

These are the checks I ran myself rather than delegating, either because they
change global state that would have broken the testers running concurrently
(the spend cap), because they are code-level rather than screen-level, or
because they are claims I was about to write into a checklist somebody will
trust.

Date: 2 December 2026. Branch `phase-11-ai`. Database `gym_saas_signoff`,
built from the two SQL deliverables the way the no-SSH test host will be.

---

## Deploy path (AI_SETUP.md, the no-SSH route)

Rehearsed in full. **The documented path works as written; no step needed
correcting.** Details and the resulting checklist are in
`DEPLOY_CHECKLIST.md`.

| Step | Result |
|---|---|
| Base schema, then drop the three Phase 11 migrations and their rows | `migrate:status` showed all three **Pending** — a host that has the app but never ran them |
| Import `deliverables/ai/ai_phase11_schema.sql` | No errors |
| Import `deliverables/usda/usda_local_foods.sql.gz` | No errors |
| Counts | **8,262** `usda_foods`, **14,636** `usda_food_portions`, `ai_usage_logs` present and empty |
| `users.ai_*` columns | All three present; `ai_features_enabled` defaults to `0` |
| `php artisan migrate` afterwards | **`INFO Nothing to migrate.`** |
| Seed + sign in + live AI call | Worked; one row written to `ai_usage_logs` |

---

## Test 1 — calories come only from USDA, never the model

Verified three ways.

**1. Structurally, in the code.** `FoodAnalyzer::SCHEMA` — the JSON schema the
model is constrained to — has **no calorie and no macro fields at all**. The
properties are `food_found`, `label`, `search_name`, `preparation`, `quantity`,
`unit`, `grams`, `confidence`. `strict: true` on the provider side makes that
the only possible shape, so there is nowhere for the model to put an invented
number. `scale()` reads every figure from the USDA row returned by
`UsdaFoodData::searchMany()`. The system prompt also tells the model outright
that it does not report nutrition, and carries a prompt-injection defence.

**2. Live, through the real provider**, one call per case:

| Case | Model said | Matched USDA row | kcal/100g |
|---|---|---|---|
| `two fried eggs` | prep **fried**, conf high | 173423 Egg, whole, cooked, **fried** | 196 |
| `one hard-boiled egg` | prep **boiled**, conf high | 173424 Egg, whole, cooked, **hard-boiled** | 155 |
| `150g raw chicken breast` | prep **raw**, conf high | 171052 Chicken… meat only, **raw** | 119 |
| `150g grilled chicken breast` | prep **grilled**, conf high | 171477 Chicken… breast, **cooked, roasted** | 165 |

All four preparation distinctions are correct. This is the central claim of
the feature — raw vs cooked is a 40% error on a food the model identified
perfectly — and it holds.

**3. Against the database itself.** Every per-100g figure the API returned
matches its `usda_foods` row exactly (checked by `fdc_id`: 173423→196,
173424→155, 171052→119, 171477→165, 170402→19, 168001→519), and the scaling
arithmetic is right in every case:

```
196 x 100/100 = 196.0     API returned 196.0
155 x  50/100 =  77.5     API returned  77.5
119 x 150/100 = 178.5     API returned 178.5
165 x 150/100 = 247.5     API returned 247.5
```

### The two awkward cases, reported honestly

**A branded food.** `a Snickers bar` → confidence **low**,
`match_uncertain` **true**, matched "Candies, milk chocolate coated peanuts"
(519 kcal/100g, score 4.0). That is the honest answer: the local dump is
USDA's *curated generic* set, so named supermarket products are not in it.
Branded products and barcodes need the live FoodData Central API and a
`USDA_API_KEY`. The member sees a flagged, low-confidence row rather than a
confident wrong one.

**A food that does not exist.** `three slices of zorblax fruit` →
`food_found` **true**, confidence **low**, `match_uncertain` **false**,
matched "Chayote, fruit, raw". The uncertainty flag is computed from word
overlap alone, and the one real word, "fruit", carries the nonsense word past
the 0.5 threshold.

I nearly logged this as a bug and it is not one: the review screen shows its
warning when `confidence === 'low' || uncertain`, so this row *is* flagged to
the member — by confidence rather than by overlap. Agent 1 was asked to
confirm that on screen rather than take the code's word for it.

Worth knowing rather than fixing: **clear** non-food is refused properly —
`a bicycle` and `my car keys and a stapler` both returned `food_found: false`
with no items. It is a made-up food *name* containing a real food word that
slips through, and it slips through flagged.

---

## Test 7 — access control, at the API

Every gate checked with a real token. All correct, all with plain-language
messages.

| Who | What happened |
|---|---|
| Flag off by default | Every seeded and newly created account came up `ai_features_enabled = 0` |
| Flag off, member | `403` `ai_not_enabled_for_user` — "…is in testing and is not switched on for your account yet." |
| Consent withheld | `403` `ai_consent_required`, and `/ai/status` returns `consent_required: true` so the UI can prompt |
| Logged out | `401 Unauthenticated` |
| Admin on a member AI route | `403` `member_only` — "Administrator accounts do not have personal food… records", with a `/dashboard` redirect |
| Admin enabling AI **on** an admin account | `422` `member_only` — "Administrator accounts have no personal food journal…" |
| Admin enabling AI on a real member | `200`, flag true; switching back off `200`, flag false |
| Physician token on a member AI route | `401` — physicians are a separate model with their own guard, so a physician token is simply not a member token |

Note on the brief: it expected "admin gets 422 member_only". **Both statuses
exist and both are right** — 403 when an admin calls a member route (they are
authenticated but not entitled), 422 when the admin screen is asked to enable
AI *on* an admin account (a validation failure about the target). I checked
both rather than assuming one was wrong.

---

## Test 9 — the cost cap

Run as backend tests on in-memory SQLite rather than in the browser, because
changing the cap is global and would have broken the two testers running at
the time.

**Already covered, and covered well.** `AiGroundworkTest` has
`test_a_cap_of_zero_is_reported_as_no_cap_rather_than_no_budget` and
`test_a_cap_of_zero_really_does_let_spending_through` — the second being what
makes the first honest. `AiUsageController` sends `uncapped: true` with
`remaining_usd: null` and `percent_used: null` rather than zeros, and the
admin screen renders that as words: "with no spending cap set", no progress
bar, and "Nothing will stop this spending. Set a monthly cap below."

So the brief's concern — *a cap of zero must not show "$0.00 left"* — is
handled at both layers. A cap of zero switches the cap **off**; showing
"$0.00 left" would be the most reassuring possible description of the least
safe state.

### One thing I did fix

`AiGate::remainingBudgetUsd()` answered `0.0` for an uncapped month — exactly
the wrong answer the controller takes care to avoid. It had **no callers**,
which is the only reason it never reached a screen. Left alone it is a trap for
whoever needs a remaining figure next, so it now returns `?float` — `null` when
there is no cap — matching the controller. Pinned by
`test_the_gate_reports_no_remaining_budget_figure_when_there_is_no_cap`.

Severity LOW: latent, never user-visible.

---

## Test 10 — failure paths, at the provider boundary

The brief's list is already covered exhaustively by the backend suite with
`Http::fake`, which is the right place for it — the mapping from a provider
fault to our own status and code does not need a browser.

| Brief's case | Covering test |
|---|---|
| Timeout, retried or not depending on the remaining budget ("6s then 2s") | `test_a_text_timeout_is_retried_because_a_second_try_still_fits`, `test_a_vision_timeout_is_not_retried_because_a_second_try_does_not_fit` |
| 429 | `test_it_retries_once_on_a_429_and_then_succeeds` |
| 500 | `test_it_retries_once_on_a_500_and_then_gives_up` |
| Bad JSON | `test_malformed_json_is_rejected`, `test_json_that_breaks_the_schema_is_rejected`, `test_a_truncated_response_is_rejected`, `test_an_extra_field_is_rejected_rather_than_ignored`, `test_an_empty_response_is_rejected`, `test_a_refusal_is_rejected_rather_than_read_as_an_empty_plate` |
| USDA outage, and no false "unreachable" banner | `test_a_food_database_outage_is_reported_as_an_outage` (503 → `food_database_unavailable: true`) vs `test_…no_matches…` (empty result → `false`). The member needs "we could not look that up" and "that food is not in the database" to look different, because they act on them differently |
| Not retried when it should not be | `test_it_does_not_retry_a_400`, `test_it_does_not_retry_a_401` |
| `AI_TEMPERATURE` left unset | `test_temperature_is_omitted_unless_configured` |

`AiFailureIsContainedTest` additionally runs the whole app — manual logging,
journal totals, search, custom foods, the rest of the app — against four
broken states (kill switch off, cap reached, no API key, daily limit used up)
and asserts each still works and spends nothing.

What backend tests cannot show is what is on the screen afterwards. That was
given to the adversarial tester.

---

## Test 17 — suites and builds

| | |
|---|---|
| `php artisan test` | **300 tests, 1,189 assertions, all passing**, exit 0 |
| `npx tsc --noEmit` | clean, exit 0 |
| `npx next lint` | clean, exit 0 |
| `npx next build` | **Compiled successfully in 39.6s**, exit 0 |

(Plus the two tests added during this pass; counts in the final report.)

---

## Live OpenAI spend, from `ai_usage_logs`

| | |
|---|---|
| Calls made by this session | **9** |
| Cost logged | **$0.001336** |
| Model | `gpt-6-luna` (text), per `AI_TEXT_MODEL` |
| Latency | 3.3s to 12.1s; the first call of a session was the slowest, average 5.5s |
| `AI_TEMPERATURE` | unset throughout, and pinned by a test |

Two of the nine were `429 rate_limit` refusals that cost nothing — I ran five
calls inside one minute and `ai_per_minute_per_user` is 4. That is correct
behaviour with an honest message ("That was a lot of requests at once. Please
wait a moment and try again."), not a fault.

Agents were each given their own account and a hard call budget; their own
counts are in their reports and the total is reconciled in the final report.
