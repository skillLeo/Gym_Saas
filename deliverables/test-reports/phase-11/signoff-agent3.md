# Phase 11 sign-off — Agent 3 (adversarial review)

**Tests owned:** 6 (consent in the browser), 7 (browser half only), 8 (isolation),
10 (failure paths on screen), 11 (double-click and rapid taps).

**Build under test:** branch `phase-11-ai`, working tree as handed over — including the
uncommitted fixes to `app/Services/Ai/AiGate.php` and `app/Services/Ai/FoodAnalyzer.php`
(the `match_uncertain` threshold now `<= 0.5`). I changed no application file and ran no
git command that writes.

**Live OpenAI calls made: 1.** `ai_usage_logs` id 21 — user 6, `food_analyze_text`,
`gpt-6-luna`, status `ok`, $0.000159, 2026-12-02 06:23:30. That one call is the
double-click billing test (T11.1), which is the only test that cannot be done honestly
without the real provider. Everything else was driven with `page.route` interception or
with requests whose bodies die in validation before the provider is reached.

**How the browser was driven:** `page.mouse.move/down/up` at measured positions and
`page.keyboard.type` only, through a copy of `tests/browser/phase11/harness.mjs`'s
`mouseClick` (re-measures and verifies `elementFromPoint` before every press). No
`locator.click()`, no `page.fill()`, no state injection. All assertions go through
`frontend/src/locales/en.json`, never through English literals.

**Verdict: no CRITICAL or HIGH findings. Three bugs, one MEDIUM and two LOW.**
Isolation (test 8) is clean on every probe. The two bugs a previous pass fixed in test 11
did **not** reopen under any burst I could produce.

---

## 1. Results

Screenshot paths are relative to
`c:\xampp\htdocs\Gym_Saas\deliverables\test-reports\phase-11\signoff-screenshots\`.

### Test 6 — consent, in the browser

| ID | Steps | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| T6.1 | Sign in as `signoff-noconsent` with mouse+keyboard, open `/food-journal`, press "Add with camera, voice or text". Record every request the page makes. | Entry point visible (consent is the one "no" the member can fix); the notice is the first thing shown; nothing is sent. | Entry point present. "Before you start" shown; chooser not rendered behind it. **0** requests to `/ai/food-log/analyze`, **0** `POST /api/ai/consent`. All four promises on screen (photos not kept / nutrition from a database / you check before saving / can be withdrawn). | **PASS** | `T6-consent-notice-first.png` |
| T6.2 | Same page never accepted on that account. Checked every request URL for a provider host. | The browser never talks to OpenAI directly. | 0 requests matching `openai`/`anthropic`/`googleapis`. | **PASS** | — |
| T6.3 | `signoff-c`, consent revoked first (T6.5). Open the sheet, press "I understand — continue" with the real mouse; capture the POST body. | The notice reappears; accepting is versioned. | Notice reappeared. Body was exactly `{"version":"1","accepted":true}`. Chooser opened. No analysis sent by accepting. | **PASS** | `T6-after-accept.png` |
| T6.4 | API: `POST /api/ai/consent` with `version:"0"` and with `version:"99"`. | Refused, not silently recorded. | `409` `{"code":"ai_consent_version_mismatch","consent_version":"1"}` both times. | **PASS** | — |
| T6.5 | API: `DELETE /api/ai/consent` as `signoff-c`, then `GET /api/ai/status`, `POST /ai/food-log/analyze` (text), `POST /ai/food-log/confirm`. | Revocation closes the gate for everything that spends or writes. | `ai_consent_at`/`ai_consent_version` both `NULL`. status → `available:false, reason:ai_consent_required, consent_required:true`. analyze → `403 ai_consent_required`. confirm → `403 ai_consent_required`. `ai_usage_logs` unchanged, so nothing reached the provider. | **PASS** | — |
| T6.6 | Re-ask after a reword: set `users.ai_consent_version='0'` for user 6 directly (my own fixture; `.env` untouched, `AI_CONSENT_VERSION` still `1`). Then `GET /ai/status`, then the browser. | A stale stored version must be treated as no consent. | status → `consent_required:true`, `consent_version:"1"`. analyze → `403 ai_consent_required` with no provider call. In the browser the entry point still showed and the notice was asked again; accepting wrote version `1` and restored the account. | **PASS** | `T6-stale-version-reasked.png` |

### Test 7 — browser half only (the API matrix was already done and was not redone)

| ID | Steps | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| T7.8 | Sign in as `signoff-off` (AI flag off, left off), open `/food-journal`, wait for the status call, read the whole page. | The AI entry point is **absent**, not present-but-broken; manual logging still works. | "Add with camera, voice or text" absent. No stray consent notice, chooser, review screen or AI error view anywhere on the page. `/api/ai/status` was called (twice) and the feature then hidden; **0** requests to any `/ai/food-log/` route. 5 add/log controls still present. | **PASS** | `T7-flag-off-journal.png` |
| T7.9 | Sign in as admin (`kelvin`), `/admin/users`, type the admin's own email into Search, then press the camera toggle on the admin's own row with the real mouse. | The toggle is disabled with a reason, not pressable-and-failing. | `disabled=true`, `title="Admins have no food journal, so AI logging does not apply"`. A real press sent **0** requests to `/ai-features` and raised no error toast. | **PASS** | `T7-admin-toggle-disabled.png`, `T7-admin-toggle-after-press.png` |
| T7.10 | `/admin/users/2` (the admin's own detail page), then `/admin/users/6` (a real member). | The admin page explains instead of offering a dead switch; the member page offers it. | Admin page: "AI food logging does not apply to admin accounts — they have no food journal.", no switch rendered. Member page: "Photo, voice and text food logging" switch present. | **PASS** | `T7-admin-detail-no-switch.png`, `T7-member-detail-switch.png` |

### Test 8 — isolation

Attacker: `signoff-c` (user 6, slots 19–24). Victim: `signoff-victim` (user 7, slots 25–30).
Victim fixtures created first: `food_log_entries` id **29** (via `/ai/food-log/confirm` as the
victim), private custom `food_items` id **15** "Victim Secret Shake", and `ai_usage_logs` id **16**
(inserted directly — generating one would have cost a provider call).
There is no member-facing GET-by-id route for journal entries or AI usage rows (checked
`routes/api.php`), so ids were enumerated through the routes that do take one.
Every request below used **A's bearer token only**.

| ID | Probe | Status codes seen | Leak? | Result |
|---|---|---|---|---|
| T8.1 | `GET /food-log?date=2026-12-02` | 200 | Only A's own slots 19–24, all empty. Victim's 615 kcal entry absent. | **PASS** |
| T8.2 | `PUT /food-log/{id}` `servings=9`, ids 9, 15, 21, 22, 23, 28, 29 (others' rows) | **403** `Unauthorized.` on every one | none — refused before validation | **PASS** |
| T8.3 | `PUT /food-log/{id}`, ids 30, 99999 (non-existent) | **404** model-not-found | none | **PASS** |
| T8.4 | `DELETE /food-log/29` (victim's row) | **403** | row 29 verified still present, `servings 1.50`, `615 kcal` | **PASS** |
| T8.5 | `DELETE /food-log/99999` | **404** | none | **PASS** |
| T8.6 | `POST /ai/food-log/confirm` with `meal_slot_id` 25,26,27,28,29,30 (victim's) and 1,7,13 (other members') | **403** `Unauthorized.` on all nine | nothing written | **PASS** |
| T8.7 | Same with `meal_slot_id: 99999` | **422** `The selected meal slot id is invalid.` | none | **PASS** |
| T8.8 | `POST /ai/food-log/confirm` into A's **own** slot 19 with spoofed `user_id:7`, `member_id:7`, `id:29`, `entry_id:29` and `items[0].user_id:7` | **201** | Row written as `user_id 6`, `id 30` — every spoofed field ignored | **PASS** |
| T8.9 | `POST /ai/food-log/confirm` with `items[0].food_item_id: 15` (victim's private custom food) | **422** `That food is not available to your account.` | none | **PASS** |
| T8.10 | `PUT /meal-slots/25`, `DELETE /meal-slots/26` (victim's slots) | **403** both | slots verified unchanged (`25 Meal 1`, `26 Snack 1`, both `user_id 7`) | **PASS** |
| T8.11 | `GET /admin/ai-usage`, `GET /admin/ai-usage?user_id=7`, `POST /admin/ai-usage/settings`, `POST /admin/users/6/ai-features` | **403** `admin_required` on all four | none | **PASS** |
| T8.12 | `GET /admin/users/7` | **403** `Super admin access required.` | none | **PASS** |
| T8.13 | `GET /food/custom`, `GET /food/recent`, `GET /food/search?q=Victim Secret Shake` | 200, 200, 200 | `custom_count: 0`; 0 occurrences of "Victim Secret Shake" in any response | **PASS** |
| T8.14 | `POST /food-log` and `POST /food-log/from-api` into victim slot 25 (the two non-AI write paths) | **403** both | nothing written | **PASS** |
| T8.15 | `DELETE /ai/consent` with A's token | 200 — but it revoked **A's own** consent; the endpoint takes no id, so there is nothing to aim at another member | victim's consent verified intact (`2026-12-02 05:21:41`, version 1) | **PASS** |

Two extra integrity probes while I had the token (not requested, but they are the thing an
isolation failure would be used for):

| ID | Probe | Actual | Result |
|---|---|---|---|
| T8.16 | `confirm` a **known** USDA id (`168772`) while asserting `calories: 99999, protein/carbs/fat: 9999` | Stored as the authoritative **410 kcal / 6.9 / 82.8 / 6.4**. Shared `food_items` row 14 unchanged. | **PASS** |
| T8.17 | `confirm` an **unknown** external id (`ZZZ-not-real-999`) with `calories: 99999` | Accepted, but written as `food_items` id 27 with `is_custom=1, created_by_user_id=6` — the wrong number is confined to the member who sent it, exactly as `FoodJournal::resolveExternalFood()` documents. | **PASS** (by design) |

**Nothing other than 403/404 reached another member's data, and no probe leaked a single field.**

### Test 10 — failure paths, on the screen

Every failure injected with `page.route` at our own API's edge. Checks per case: a message
that says what happened / a "Try again" affordance where appropriate / a route to manual
logging / nothing left spinning.

| ID | Injected | Message | Try again | Manual | Spinner | Result | Screenshot |
|---|---|---|---|---|---|---|---|
| T10.1 | `429` `code:ai_limit_reached, reason:cap_reached` | the monthly-budget sentence, verbatim | absent — correct, it will not work until next month | yes | 0 | **PASS** | `T10-cap-reached.png` |
| T10.2 | `429` `code:ai_limit_reached, reason:rate_limit` | "That was a lot of requests at once. Please wait a moment and try again." | **absent** | yes | 0 | **FAIL** — see BUG 2 | `T10-rate-limit.png` |
| T10.3 | `503` `code:ai_unavailable` | the "having trouble right now" sentence | present | yes | 0 | **PASS** | `T10-ai-unavailable.png` |
| T10.4 | bare `500` | "Something went wrong reading your meal. Nothing was saved." | present | yes | 0 | **PASS** | `T10-http-500.png` |
| T10.5 | request held open, never fulfilled | 0–12 s "Working on it / This usually takes about ten seconds", Cancel offered, spinner running; at 12 s "Still going…"; at 30 s the sheet gives up with "This is taking longer than it should. Nothing was saved…" | present | yes | 0 after give-up | **PASS** | `T10-no-response-waiting.png`, `T10-no-response.png` |
| T10.6 | `200` with truncated JSON | "Something went wrong reading your meal. Nothing was saved." | present | yes | 0 | **PASS** | `T10-malformed-json.png` |
| T10.7 | `200`, `food_database_unavailable: true`, two items, **no** matches | review screen reached (not the error view); banner "The food database could not be reached…"; each row "…so this one was never looked up"; per-row **Try again** and **Search for this food**; Save correctly disabled | per-row | yes | 0 | **PASS** | `T10-usda-outage.png` |
| T10.8 | `200`, `food_database_unavailable: **false**`, one item, no matches | **no** outage banner; row reads "Nothing in the food database matched this. Search for it below, or remove it."; no pointless per-row Try again; search offered | n/a | yes | 0 | **PASS** | `T10-food-not-found.png` |
| T10.9 | `200`, `food_database_unavailable: true` but every row matched | no banner at all | n/a | yes | 0 | **PASS** | `T10-outage-but-all-matched.png` |
| T10.10 | Two-item draft; member retypes row 1's weight 100→275 with the real keyboard and deletes row 2; then `/confirm` returns `500` | Member stays on **Check before saving**; weight field still `275`; calorie preview still `1127.5` (410 × 2.75); deleted row has not returned; "Your meal could not be saved…" raised; Save re-pressable; error view did **not** replace the review screen | n/a | yes | 0 | **PASS** | `T10-corrections-before-failure.png`, `T10-corrections-kept-after-failure.png` |
| T10.11 | Same, but `/confirm` returns `429 cap_reached` (the case `/confirm` is deliberately exempted from) | corrections still on screen, still on the review step | n/a | yes | 0 | **PASS** | `T10-confirm-429-corrections-kept.png` |
| T10.12 | Laravel's own `429` `{"message":"Too Many Attempts."}` on `/analyze` — the one the server really produces, see BUG 1 | Dialog text, read verbatim: *"That did not work / Something went wrong reading your meal. Nothing was saved. / Log manually instead / Try again"*. Nothing says the member hit a limit or that waiting would help. | present | yes | 0 | **FAIL** — part of BUG 1 | `T10-framework-429.png` |
| T10.13 | Same `429` on `POST /ai/consent` while the account reads as un-consented | Stays on the notice, Accept re-pressable, nothing spinning — but the toast is "We could not save your choice. Please try again.", which invites an immediate retry that also fails. | n/a | n/a | 0 | **FAIL** — part of BUG 1 | `T10-consent-429.png` |

**The important distinction holds:** a genuine outage (T10.7) and "that food is not in the
database" (T10.8) read differently, and the outage banner does not appear when it is not
true of anything on screen (T10.9).

### Test 11 — double click and rapid taps

Billed calls counted from `ai_usage_logs` in MySQL before and after; saved entries counted
from `food_log_entries where user_id = 6`.

| ID | Steps | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| T11.1 | **Live provider.** Type "two boiled eggs", measure "Find these foods" once, two press/release pairs 110 ms apart at that same point. | exactly 1 billed call, 1 request, sheet survives | 1 new `ai_usage_logs` row (id 21). 1 `/analyze` request. Landed on **Check before saving** — the sheet was not dismissed by the second press. 0 new journal rows. Nothing spinning. | **PASS** | `T11-double-click.png` |
| T11.2 | Analyze intercepted with a 5 s delay. Seven taps, 70 ms apart, at one measured point. | exactly 1 request | **1** request reached the API boundary; browser issued **1**; `ai_usage_logs` moved by **0**, which is the proof that nothing beyond that one request could have been billed. Landed on the review screen. | **PASS** | `T11-analyze-burst.png` |
| T11.3 | Analyze intercepted with a 9 s delay. While loading: (a) press at x=24,y=450 — clearly on the scrim; (b) press Escape; (c) press at 720,640 where the button was before the shorter loading view moved things. | sheet stays open, the paid-for analysis still arrives, no second call | Sheet stayed open through all three. Still **1** request. Analysis arrived at the review screen. | **PASS** | `T11-tap-beside-sheet.png`, `T11-tap-beside-sheet-result.png` |
| T11.4 | Press Cancel on the loading view. | back to the chooser | **Error view**: "That did not work / This is taking longer than it should. Nothing was saved — log this meal by hand and carry on." Sheet stayed open, nothing spinning, no second request, and "Try again" does get back to the chooser. | **FAIL** — BUG 3 | `T11-cancel-shows-error.png` |
| T11.5 | Review screen, double click "Save to journal" (2 presses, 110 ms). | exactly 1 entry | **1** new row (`49 / slot 19 / food 14 / 1.00`). Nothing spinning. | **PASS** | `T11-confirm-double-click.png` |
| T11.6 | Seven taps on Save, 35 ms apart. | exactly 1 entry | **1** new row (`50`). | **PASS** | `T11-confirm-burst.png` |
| T11.7 | Five presses on Save with **no gap at all**. | exactly 1 entry | **1** new row (`51`). | **PASS** | `T11-confirm-burst-nogap.png` |
| T11.8 | Press Save, then four more presses at 220/180/200/250 ms — straddling the moment the sheet closes. | exactly 1 entry, no error | **1** new row (`52`). No error on screen. Sheet closed cleanly, not stuck. Nothing spinning. | **PASS** | `T11-confirm-while-closing.png` |
| T11.9 | Reopen the sheet after a save. | clean chooser, no stale draft | Chooser shown, no previous draft or totals. | **PASS** | `T11-reopen-clean.png` |

**Both previously-fixed bugs stayed fixed.** The `runningRef` door in `run()` held against a
double click and against a seven-tap burst; `dismissible={step !== 'loading'}` held against a
scrim tap, Escape, and a press where the button used to be.

---

## 2. Bugs

### BUG 1 — MEDIUM — one rate-limit bucket is shared by every throttled route, so unrelated activity locks a member out of AI logging *and* out of granting consent, with a message that blames the system

Laravel's `ThrottleRequests::resolveRequestSignature()` keys an inline `throttle:N,1` on
`sha1($user->getAuthIdentifier())` **and nothing else** — not the route. So every inline
throttle in `routes/api.php` increments **one** counter per member; only the threshold
differs. Phase 11 put three of them on routes used in quick succession in a single flow:

```
/ai/food-log/analyze   throttle:12,1
/ai/food-log/confirm   throttle:30,1
/ai/consent            throttle:10,1
/uploads/image         throttle:20,1      (and ~15 more across the app)
```

**Reproduction A — inside the feature** (`throttle-bucket.sh`, recorded output
`throttle-bucket-out.txt`, both in the scratchpad folder named at the end of this report;
reproduced twice, about half an hour apart). Wait a minute for the window to clear, then as
`signoff-c`:

1. `POST /api/ai/food-log/analyze` with an empty body → `422 "Send a photo, a voice recording, or a description of your meal."` (bucket is cold)
2. `POST /api/ai/food-log/confirm` with body `{}` — thirteen times → `422` each (a throttle hit, but nothing written)
3. `POST /api/ai/food-log/analyze` with an empty body again → **`429 {"message":"Too Many Attempts."}`**, although `/analyze` has been called exactly **once** this minute against a limit of 12
4. `POST /api/ai/consent` → **`429`**, although it has been called **zero** times this minute against a limit of 10

**Reproduction B — from a completely unrelated feature**
(`throttle-crossfeature.sh`, recorded output `throttle-crossfeature-out.txt`). Same cold start, then twelve
`POST /api/uploads/image` with no file (`422` each), then `/analyze` → **429**, and
`/ai/consent` → **429**. A member who uploads a few progress photos, posts a few community
reactions and sends a few messages in the same minute — about twelve requests across four
features — is then refused by the AI feature.

**What the member sees.** Laravel's throttle response carries no `code`, so
`toAiError()` (`frontend/src/lib/aiFoodLog.ts`) falls through to `code: 'unknown'` and the
sheet shows its generic sentence. Dialog text read verbatim from the page:

```
That did not work
Something went wrong reading your meal. Nothing was saved.
Log manually instead
Try again
```

Nothing says a limit was hit or that waiting would help; "Try again" pressed immediately
fails the same way. On `/ai/consent` the toast is "We could not save your choice. Please try
again." — so a member can be unable to **opt in at all** for up to a minute, and is told to
do the one thing that will not work.

Nothing is charged and it clears in 60 seconds, which is why this is MEDIUM rather than
higher. But the gate's own carefully-worded 429s (`cap_reached`, `rate_limit`,
`daily_limit`) are never the ones a member actually meets first when they are busy — this
one is, and it is the only AI refusal in the whole feature that does not say what happened.

Screenshots: `T10-framework-429.png`, `T10-consent-429.png`.

### BUG 2 — LOW — the per-minute refusal tells the member to try again and then removes the Try again button

`AiFoodLogSheet.tsx`'s `ErrorView` hides "Try again" whenever
`err.code === 'ai_limit_reached'`. That single code covers three different reasons, and
`AiGate::assertWithinLimits()` already distinguishes them: `cap_reached` (next month),
`daily_limit` (tomorrow) and `rate_limit` (**sixty seconds**). The middleware sends
`reason` in the body and `toAiError()` already carries it through to `AiError.reason` — it
is simply never read.

Reproduce: make `/ai/food-log/analyze` answer
`429 {"code":"ai_limit_reached","reason":"rate_limit","error":"That was a lot of requests at once. Please wait a moment and try again.","fallback":"manual"}`
and run the Type flow. The screen reads:

```
That did not work
That was a lot of requests at once. Please wait a moment and try again.
Log manually instead
```

The message asks for a retry the screen does not offer. Hiding the button is right for
`cap_reached` and `daily_limit` and wrong for `rate_limit`. (Closing and reopening the sheet
does get back in, so nothing is lost — hence LOW.)

Screenshot: `T10-rate-limit.png`.

### BUG 3 — LOW — pressing Cancel during an analysis shows "That did not work", blaming the app for the member's own choice

`AiFoodLogSheet.tsx`:

```js
const cancel = useCallback(() => {
  abortRef.current?.abort();
  setStep('choose');
  setSlow(false);
}, []);
```

The abort rejects the in-flight `analyze()` promise. `run()`'s `catch` then runs
`setError(toAiError(e, …)); setStep('error')`, which lands **after** `setStep('choose')` and
overwrites it. `run()` has no way to tell a member-initiated cancel from the 30 s give-up
timer, which also calls `controller.abort()` — so both produce the timeout wording.

Reproduce: intercept `/ai/food-log/analyze` with a long delay (or just press Cancel during a
real slow analysis), press "Cancel" on the loading view. Observed:

```
That did not work
This is taking longer than it should. Nothing was saved — log this meal by hand and carry on.
Log manually instead
Try again
```

The sheet's own comment says "the loading view carries its own Cancel, which aborts the
request as well as closing the view" — the view it closes is not the one it opens. The member
is told the system was slow when they simply changed their mind, which is the kind of
statement the project's honesty rules exist to prevent. Recoverable: "Try again" returns to
the chooser, and no second request is made.

Screenshot: `T11-cancel-shows-error.png`.

---

## 3. What I could not test, and why

1. **The "Which food" and "Meal" dropdowns.** On desktop these are a native `<select>`; the
   option list is drawn by the browser, not the page, so there is no honest way to choose an
   option with `page.mouse`. The "corrections survive a failure" test therefore used two
   corrections that *can* be made with real mouse and keyboard — retyping the weight and
   deleting a row. **A member changing the chosen food and then hitting a failure is
   untested.** (The mobile sheet-picker variant, which *is* ordinary buttons, was also not
   exercised — see 4.)
2. **Snap and Say.** `P11_FIXTURES` was not provided, and headless Chromium has no camera or
   microphone, so the photo and voice paths were never driven. Test 11's double-click and
   burst guards were exercised only through the Type path. They share one `runningRef` door
   in `run()`, so the guard is the same code — but the photo path reaches `run()` from a file
   `change` event and the voice path from `recorder.onstop`, and **neither of those entry
   points was exercised at all**.
3. **Mobile viewport.** Everything ran at 1440×900. The sheet at 390×844 — where the layout
   that produced the original "second press lands on the scrim" bug is different again — was
   not tested.
4. **A real provider or USDA outage.** Both were simulated at our own API's edge with
   `page.route`. Breaking the actual upstream would have meant editing `.env` or a global
   setting, which I was told not to do and which would have corrupted the other agent running
   concurrently.
5. **A real `AI_CONSENT_VERSION` bump.** I cannot edit `.env`, so the re-ask was tested by
   making the *stored* version stale (`users.ai_consent_version = '0'` for my own account)
   against a configured `1` — which is the same comparison `AiGate::hasCurrentConsent()`
   makes, but is not literally a reworded notice being deployed. I added **no** backend test
   file; both halves of the version check (`403` from the gate, `409` from
   `AiController::consent()`) were provable against the running API.
6. **Test 7's API matrix** — not redone, as instructed.
7. **The admin AI-usage screen itself** (`/admin/ai-usage` rendering, cap display, kill
   switch) — not mine; I only checked that a member gets `403` from its endpoints.
8. **Concurrency caveat, stated for the record.** The working tree changed under me while I
   was writing up, between 06:32 and 06:35 UTC, and the frontend is running `next dev`,
   which hot-reloads. None of these are my edits:
   - `frontend/src/components/ui/Controls.tsx` — `aria-label` added to the desktop `<select>`
   - `frontend/src/app/settings/page.tsx`
   - `frontend/src/components/ui/Sheet.tsx` — focus is now restored to the opener on close
   - `frontend/src/store/authStore.ts`

   I checked the `Sheet.tsx` diff specifically, because test 11.3 turns on that file: it
   touches only the focus effect, not `dismissible`, not the scrim's `onClick`, not the
   Escape handler — so the scrim/Escape results stand. Every browser run in this report
   except the final re-capture of `T10-framework-429.png` predates all four changes, and
   nothing I assert depends on any of them. A verifier re-running against a newer tree
   should expect the same results but is right to re-check 11.3 if `Sheet.tsx` moves again.

---

## 4. Data I left behind

So the verifier is not confused by rows I created. No global AI setting was touched
(`ai_enabled`, `ai_monthly_cap_usd`, `ai_daily_limit_per_user`, `ai_per_minute_per_user` all
untouched — `system_settings` holds no `ai%` rows, so they are still at the `config/ai.php`
defaults). `signoff-off` is still off; `signoff-noconsent` still has no consent; `kelvin`
untouched; `signoff-a`, `-b`, `-d`, `-live` never signed in to.

| Table | Rows | Why |
|---|---|---|
| `food_log_entries` | **29** (user 7, slot 25) | victim fixture for test 8 |
| `food_items` | **15** "Victim Secret Shake" (custom, owner 7) | victim fixture for test 8 |
| `ai_usage_logs` | **16** (user 7) | victim fixture, inserted by hand to avoid a provider call |
| `ai_usage_logs` | **21** (user 6) | the one live OpenAI call, test 11.1 |
| `food_log_entries` | **30, 53, 54** (user 6) | test 8 confirm probes |
| `food_log_entries` | **49, 50, 51, 52** (user 6) | test 11 confirm bursts — one row each, which is the result |
| `food_items` | **27** "Poisoned Food", 99999 kcal (custom, owner 6) | the tamper probe T8.17. It is `is_custom` and owned by `signoff-c`, so it is private to that account and cannot reach anyone else's search |

`signoff-c`'s consent was revoked once (T6.5) and its stored version made stale once (T6.6);
both were restored through the interface and it currently holds version `1`, consented
2026-12-02 06:12:25.

Throwaway scripts (none in the repo):
`C:\Users\SAIFUR~1\AppData\Local\Temp\claude\499704ac754254a4\0eb672ba-bd39-4433-a982-7b480825fa5d\scratchpad\agent3\`
— `lib.mjs` (real-mouse harness), `t6.mjs`, `t6b-t7.mjs`, `t8-isolation.sh`, `t10.mjs`,
`t10b.mjs`, `t10c.mjs`, `t11-live.mjs`, `t11.mjs`, `t11b.mjs`, `t11c.mjs`,
`throttle-bucket.sh`, `throttle-crossfeature.sh`, `dialogtext.mjs`, plus the
`*-results.json` and `*-out.txt` they produced (`t6-results.json`, `t6b-t7-results.json`,
`t10-out.txt`, `t10b-results.json`, `t10c-out.txt`, `t11-out.txt`, `t11-live-results.json`,
`t11b-out.txt`, `t11c-out.txt`, `t8-output.txt`, `throttle-bucket-out.txt`,
`throttle-crossfeature-out.txt`).
