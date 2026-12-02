# Phase 11 sign-off — Agent 2 (mobile / language / accessibility)

Account: `signoff-b@example.test` (user id 5). Branch `phase-11-ai`, commit `e1f5ad1` **plus uncommitted
changes** — see the last bullet of "Notes on the environment".
App `http://localhost:3000` (Next.js **dev** server), API `http://127.0.0.1:8001`, MySQL `gym_saas_signoff` on 3307.
Driven with Playwright 1.62.1 through `page.mouse` / `page.touchscreen` / `page.keyboard` only, reusing
`tests/browser/phase11/harness.mjs`'s `mouseClick` (which re-measures and checks `elementFromPoint`
before every press). No `locator.click()`, no `page.fill()`, no React state injection, no API calls to
set up UI state. Viewports 390x844 and 768x1024, both `hasTouch: true, isMobile: true`; 1440x900 where a
desktop width was needed.

Throwaway scripts, fixtures and raw logs:
`C:\Users\SAIFUR~1\AppData\Local\Temp\claude\499704ac754254a4\0eb672ba-bd39-4433-a982-7b480825fa5d\scratchpad\agent2\`
Screenshots: `c:\xampp\htdocs\Gym_Saas\deliverables\test-reports\phase-11\signoff-screenshots\`

---

## Live OpenAI budget

**6 live provider calls used, of a budget of 8.** Every one is confirmed by a row in `ai_usage_logs`
for `user_id = 5` (rows 17–20, 22, 23 — row 21 belongs to another agent's account):

| # | Path | Feature logged | Model | Latency |
|---|---|---|---|---|
| 1 | T3a — photo through "Choose photo" | `food_analyze_image` | `gpt-6-luna` | 13 359 ms |
| 2 | T3b — photo through "Take photo" | `food_analyze_image` | `gpt-6-luna` | 11 445 ms |
| 3 | T2 — voice, `normal.wav` (transcription) | `food_analyze_audio` | `gpt-transcribe` | 4 027 ms |
| 4 | T2 — voice, `normal.wav` (food extraction) | `food_analyze_audio` | `gpt-6-luna` | 3 674 ms |
| 5 | T2 — voice, `nonfood.wav` (transcription) | `food_analyze_audio` | `gpt-transcribe` | 3 735 ms |
| 6 | T2 — voice, `nonfood.wav` (food extraction) | `food_analyze_audio` | `gpt-6-luna` | 1 900 ms |

One voice *request* is two provider calls. Calls were spaced 35–200 s apart; no 429 was seen.
Everything else (T12, T13, T14 and the layout probes) used `page.route` interception with a canned
`/analyze` reply shaped exactly like the real one, so no budget was spent on them.
`AI_TEMPERATURE` was not touched. The API key was never printed or logged.

---

## Results

### Test 2 — Say (voice)

> **No real human microphone was used anywhere in this test.** Every clip is a *synthesised computer
> voice* produced by Windows `System.Speech.Synthesis.SpeechSynthesizer` and fed to Chromium through
> `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream
> --use-file-for-fake-audio-capture=<wav>` (48 kHz, 16-bit, mono PCM). A synthesiser is cleaner, more
> evenly paced and free of room noise, accent, mumbling and background clatter. **This test says nothing
> about how the feature behaves with a real person speaking in a real kitchen**, which is the condition
> that matters most for this feature, and that condition remains untested. Chromium also *loops* the
> fixture, so a 7-second recording of a 3.9-second clip contains the sentence two and a bit times — the
> transcripts below show that repetition, and it is the fixture's doing, not the app's.

| ID | Steps | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| T2.1 | Grant microphone, open the sheet at 390x844, read the fake audio device | the fixture is really playing | `Fake Default Audio Input`, peak amplitude 1.0 (normal.wav) and 0.88 (nonfood.wav) | **PASS** | — |
| T2.2 | Open the sheet | a Speak button is offered | present | **PASS** | `T2-recording.png` |
| T2.3 | Press Speak | recording starts and says so | "Listening. Say what you ate, then stop." shown | **PASS** | `T2-recording.png` |
| T2.4 | — | a way to stop is offered | "Stop recording" shown | **PASS** | `T2-recording.png` |
| T2.5 | Record 7 s, press Stop | the sheet says it is working | "Looking at your meal" / "Working on it" | **PASS** | `T2-loading.png` |
| T2.6 | Wait | it ends somewhere actionable | `review`, analyze HTTP 200 | **PASS** | `T2-settled.png` |
| T2.7 | Read the review screen | the transcript is shown back | "We heard — *"I had two scrambled eggs and a slice of toast. I had two scrambled eggs and a slice of toast. I had two scrambled eggs."*" | **PASS** | `T2-settled.png` |
| T2.8 | — | the transcript is parsed into foods | two rows: "Scrambled eggs" (465 kcal), "Toast" (174 kcal) | **PASS** | `T2-settled.png` |
| T2.9 | — | matching works | `Egg, whole, cooked, hard-boiled · generic`, `Bread, white, commercially prepared, toasted · generic` | **PASS** | `T2-settled.png` |
| T2.10 | — | nutrition credited to the database | "Nutrition from USDA FoodData Central" on every row | **PASS** | `T2-settled.png` |
| T2.11 | Press Save to journal | the meal saves | `POST /ai/food-log/confirm` → **201** | **PASS** | `T2-after-save.png` |
| T2.12 | Reopen the journal | the journal updates | the egg entry is listed under "Meal 1" | **PASS** | `T2-journal.png` |
| T2.13 | Repeat with `nonfood.wav` ("I went for a long walk around the park…") | speech with no food is refused honestly | "No food found", with the transcript still shown back | **PASS** | — |

The 465 kcal on "Scrambled eggs" is the honest consequence of the looped fixture saying "two scrambled
eggs" three times. It is not a portion bug.

### Test 3 — Snap (photo)

Fixture: a real photograph of a café breakfast (two plates, a cappuccino and a hot chocolate), taken
from Wikimedia Commons because **the repository contains no food-photo fixture at all** —
`storage/app/public/food/` holds four placeholder images and a company logo, none of them food.
Saved at `…\scratchpad\agent2\photos\plate.jpg`, 960x1280, 265 518 bytes.

| ID | Steps | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| T3a.1 | Press "Choose photo" at 390x844; answer the picker with `plate.jpg` | the picker opens | opened, `multiple = false` | **PASS** | — |
| T3a.2 | — | the sheet says it is working | "Working on it" | **PASS** | `T3a-loading.png` |
| T3a.3 | Wait | review screen | `review`, analyze HTTP 200, 13.4 s | **PASS** | `T3a-settled.png` |
| T3a.4 | Read the rows | the photo is read into named foods | Scrambled eggs, Mushrooms with eggs, Seasoned toast, + 6 more | **PASS** | `T3a-settled.png` |
| T3a.5 | — | nutrition credited to the database | "Nutrition from USDA FoodData Central" | **PASS** | `T3a-settled.png` |
| T3a.6 | — | the label warning is shown | "Check each item. Menus, labels and packaging can be read as food." | **PASS** | `T3a-settled.png` |
| T3a.7 | Press Save | it saves | confirm **201** | **PASS** | `T3a-after-save.png` |
| T3b.1 | Launch Chromium with `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=plate.y4m`; probe `getUserMedia({video})` | the fake camera is really there | 1 video input, 640x480 @ 30 fps, label = the y4m path | **PASS** | — |
| T3b.2 | Press "Take photo", answer with `plate.jpg` | an analysis happens | `review`, analyze HTTP 200, 11.4 s | **PASS** | `T3b-settled.png` |
| T3b.3 | Read the rows | foods named | Scrambled eggs, Mushrooms, Seasoned fish fillet, + 2 | **PASS** | `T3b-settled.png` |
| T3b.4 | Press Save | it saves | confirm **201** | **PASS** | `T3b-after-save.png` |
| T3b.5 | Inspect `getUserMedia` calls made by the page | — | **zero**: the app never opens a camera MediaStream | **PASS (info)** | — |
| T3b.6 | Inspect the hidden picker | — | `<input type="file" capture="environment" accept="image/jpeg,image/png,image/webp">` | **PASS** | — |

**Important qualification on T3b.** The app contains no `getUserMedia({video})` anywhere
(`frontend/src/components/food/ai/AiFoodLogSheet.tsx:207` is the only call and it is `{audio: true}`).
"Take photo" is a file input carrying `capture="environment"`, which hands the camera to the operating
system. So the fake video stream was **never consumed** — I proved the fixture was live and then proved
the app does not ask for it. On a desktop Chromium `capture` is ignored and the file picker opens, which
is the path I drove. **The real on-phone camera intent — tapping "Take photo" on an Android or iOS device
and having the OS camera app return a photo — could not be exercised and remains untested.**

### Test 3 (continued) — the privacy claim

The consent notice promises *"Photos and recordings are not kept — not by us, and not after the
request."* I checked all three places, before and after the six live analyses.

**(i) The filesystem.** Full recursive listings (size + mtime + path) taken before the first live call
and again after the last:

| Directory | Files before | Files after | New files |
|---|---|---|---|
| `storage/app` (incl. `public/food`, `public/avatars`) | 42 | 42 | **none** |
| `storage/framework` | 67 | 67 | **none** |
| `public/storage` | symlink → `storage/app/public`, so covered by the row above | | **none** |
| `storage/logs` | 6 | 6 | **none** (only `laravel.log` grew, by 160 bytes) |
| PHP upload temp dir (`%TEMP%\php*.tmp`) | 0 | 0 | **none** — no orphaned upload temp file was left behind |

`diff` of the before and after listings is empty for every directory. Raw listings are kept at
`…\scratchpad\agent2\snap-before\`, `snap-after\` and `snap-final\`.

**(ii) The database.** `mysql --host=127.0.0.1 --port=3307 --user=root gym_saas_signoff`:

- `ai_usage_logs` gained **exactly six rows**, one per provider call. Their entire content is
  `user_id, feature, model, input_tokens, output_tokens, estimated_cost_usd, status, latency_ms,
  created_at`. The table has **no column capable of holding media** — `DESCRIBE ai_usage_logs` shows
  only bigints, varchar(64)/(32) for `feature`/`model`/`status`, and a decimal. No filename, no
  transcript, no blob.
- Every `blob / mediumblob / longblob / longtext / mediumtext / binary / varbinary` column in the whole
  schema — **27 columns across 18 tables** (`cache.value`, `sessions.payload`, `jobs.payload`,
  `failed_jobs.payload`, `notifications.data`, `users.billboard`, …) — searched with
  `REGEXP 'base64|data:image|data:audio|JFIF|RIFF|OggS|PNG'`: **0 hits in every one**.
- Every `char/varchar/text/…` column in the whole schema searched for `%slice of toast%`,
  `%scrambled eggs%`, `%plate.jpg%`, `%meal.jpg%`, `%clip.%`: **0 hits**. The transcript does not
  survive anywhere, nor does any filename.
- `jobs` and `failed_jobs` are both empty, so nothing was queued carrying a payload.
- The only other table that grew is `cache` (+48 KB), and every new row is a
  `usda_search_<hash>` serialised PHP array of FoodData Central results. Searched for the same media
  markers: 0 hits.

**(iii) `storage/logs/laravel.log`.** The file grew by 160 bytes across all six analyses. Those 160
bytes are two lines, in full:

```
[2026-12-02 06:16:25] local.WARNING: USDA FoodData Central unreachable (pool)
[2026-12-02 06:18:03] local.WARNING: USDA FoodData Central unreachable (pool)
```

I also searched the whole 10 MB log for `base64`, `data:image`, `data:audio`, `.jpg`, `.jpeg`, `.png`,
`.webm`, `.wav`, `.m4a`, `plate`, `meal.jpg`, `clip.` — four hits, all of them historical and unrelated
(a Laravel notification e-mail's logo URL, and a July 2026 `recipes` SQL error). A search for the spoken
phrase and for the upload filenames returned **0 hits**.

**Verdict: the privacy claim holds.** No photo, no audio, no transcript and no filename was written to
the filesystem, the database or the log. This matches the code — `MediaPreparer::discard()` unlinks the
temp upload in a `finally` block (`AiFoodLogController.php:96–102`), `AiClient` logs only status codes
and error *types*, and the audio path passes a generic `clip.<ext>` name rather than the member's own.

What I could **not** verify: what OpenAI does with the bytes at their end. That is outside this
environment entirely, and the consent wording ("not after the request") is a claim about the vendor's
retention policy that no browser test can check.

### Test 12 — Languages

| ID | Steps | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| T12.1 | Switch to en/es/fr from Settings after the page has settled, at 390 / 768 / 1440, by touch and by mouse | the language aimed at is the one that results | 7 of 9 presses landed correctly; the 2 failures are **BUG 1** and **BUG 2** below | **FAIL** | `T12a-{phone,tablet,desktop}-{en,es,fr}.png` |
| T12.2 | Measure the switcher's geometry at first paint and 6 s later | no horizontal shift | widths and x identical at all three widths (phone 34→34 px, desktop 79/82/84 unchanged) — the documented "labels appear at `sm` and widen the row" shift does **not** reproduce | **PASS** | `T12a-geometry-*.png` |
| T12.3 | Same measurement, vertical | — | the row drops 77–89 px (**BUG 2**) | **FAIL** | `T12a-geometry-*.png` |
| T12.4 | Open the AI entry point in each language | it is translated | en/es/fr all found under the translated title | **PASS** | `T12b-*-chooser.png` |
| T12.5 | Scan the chooser for raw keys (`/\b(aiFood\|settings\|common\|food\|nav)\.\w+(\.\w+)+/`) | none | none in any language | **PASS** | `T12b-*-chooser.png` |
| T12.6 | Check every chooser string is present in the target language | present | all 7 present in en, es, fr | **PASS** | — |
| T12.7 | Check no English chooser string is left on a non-English screen | none | none in es or fr | **PASS** | — |
| T12.8 | The loading screen | translated | translated in all three | **PASS** | `T12b-*-loading.png` |
| T12.9 | Type a meal in each language, submit (canned analyse) | review screen | `review` in all three | **PASS** | `T12b-*-review.png` |
| T12.10 | Scan the review screen for raw keys | none | none in any language | **PASS** | `T12b-*-review.png` |
| T12.11 | Check every review string is present in the target language | present | all 10 present in en, es, fr | **PASS** | — |
| T12.12 | Check no English review string is left | none | one apparent hit, "Meal" — it is the *meal-slot name* ("Meal 1", "Snack 1"), which is account data, not an interface string (**BUG 5**) | **FAIL (minor)** | `T12b-es-review.png` |
| T12.13 | Press Save in each language | it saves | confirm **201** in all three | **PASS** | `T12b-*-after-save.png` |
| T12.14 | Reopen the journal | the meal is there | present under "Meal 1" once the slot is opened | **PASS** | `T12b-journal-after-save.png` |
| T12.15 | Leave the account in English | en | en | **PASS** | — |

The Spanish and French review screens are otherwise fully translated — "Revisa antes de guardar",
"Qué alimento", "Peso", "Nutrición de USDA FoodData Central", "Guardar en el diario", and the macro
initials are correctly localised (es `P/C/G`, fr `P/G/L`, en `P/C/F`).

### Test 13 — Mobile and PWA

| ID | Steps | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| T13.1 | Food journal at 390 and 768 | no horizontal scroll | none at either width | **PASS** | `T13-{phone,tablet}-journal.png` |
| T13.2 | Chooser, loading screen, review screen at both widths | no horizontal scroll | none anywhere | **PASS** | `T13-*-chooser/loading/review.png` |
| T13.3 | Bottom navigation at 390 and 768 | present, fits, tappable | fixed bar 390x57 / 768x57 at the bottom; 5 targets, each 78x56 / 154x56 — all ≥ 44x44; fits the width | **PASS** | `T13-phone-journal.png` |
| T13.4 | Snap / Say / Type targets | big enough, on screen | 174x84 (phone) and 234x84 (tablet); all three on screen without scrolling | **PASS** | `T13-*-chooser.png` |
| T13.5 | Focus the text box, then shrink the viewport by a 336 px (phone) / 370 px (tablet) keyboard | the field stays visible | the sheet re-centres: the box moves from y 684–772 to y **348–436** inside 508 px, and the submit button to 448–492 — both fully visible | **PASS** | `T13-{phone,tablet}-keyboard-overlap.png` |
| T13.6 | Same, the submit button | reachable | visible without scrolling | **PASS** | same |
| T13.7 | Save button on the review screen | reachable without zooming | 358x44 at y 800–844 (phone), 478x44 (tablet), on screen | **PASS** | `T13-*-review.png` |
| T13.8 | Weight fields | tappable | 62x38 and 161x44 (phone) | **PASS** | `T13-phone-review.png` |
| T13.9 | Camera permission | — | no in-page prompt: "Take photo" is `<input type="file" capture="environment">`, so the OS owns the camera. Verified at both widths | **PASS** | — |
| T13.10 | Microphone permission refused, at 390 | explained, not hung | "We could not reach your microphone. Check your browser permissions." and the sheet does not pretend to listen | **PASS** | `T13-phone-mic-denied.png` |
| T13.11 | Manifest | linked, parses, complete | `/manifest.json` 200, name/short_name/start_url `/dashboard`/display `standalone`/scope `/` all present | **PASS** | `T13-pwa.png` |
| T13.12 | Manifest icons | resolve | all 6 return 200, including 192, 512 and a maskable 512 | **PASS** | — |
| T13.13 | Viewport meta | phone layout | `width=device-width, initial-scale=1, viewport-fit=cover` | **PASS** | — |
| T13.14 | Service worker registers | — | **none registered** — but by design: `PwaProvider.tsx:50` returns early unless `NODE_ENV === 'production'`, and this host runs the dev server | **BLOCKED** | — |
| T13.15 | The shipped `sw.js` itself | installs and activates | registered by hand from the page: scope `http://localhost:3000/`, state `activated` | **PASS** | — |

Nothing was cut off or unreachable at either width.

### Test 14 — Accessibility

| ID | Steps | Expected | Actual | Result | Screenshot |
|---|---|---|---|---|---|
| T14.1 | Tab from the top of the food journal | the AI entry point is reachable | reached in 24 Tab stops | **PASS** | — |
| T14.2 | Enter on it | the sheet opens | `[role="dialog"]` present | **PASS** | `T14-sheet-open-by-keyboard.png` |
| T14.3 | Every control in the chooser | has an accessible name | 7 of 7 named; none named only by a placeholder | **PASS** | `T14-chooser-controls.png` |
| T14.4 | Playwright ARIA snapshot of the chooser | no nameless control | none | **PASS** | — |
| T14.5 | Tab to the text box, type, Tab to submit, Enter — no pointer at all | a typed meal completes | reached the review screen with the keyboard alone | **PASS** | `T14-review-by-keyboard.png` |
| T14.6 | Every control on the review screen, by computed name | named | 13 of 13 have *some* name | **PASS** | — |
| T14.7 | The icon-only buttons | named | "Close" (36x36) and "Remove this item" x2 (28x28), all from `aria-label` | **PASS** | — |
| T14.8 | ARIA snapshot of the review screen at 768 and 1440 | no nameless control | **three bare `combobox:` entries** — the two "Which food" pickers and the "Meal" picker (**BUG 3**) | **FAIL** | `T14-tablet-review-a11y.png` |
| T14.9 | Same at 390 | — | every control named; the phone sheet-picker buttons carry the id and the label | **PASS** | `T14-phone-review-a11y.png` |
| T14.10 | The sheet's dialog semantics | modal with a name | `role="dialog" aria-modal="true"`, labelled "Check before saving" | **PASS** | — |
| T14.11 | Tab to Save and press Enter | the meal confirms | 15 Tab presses, then confirm **201** | **PASS** | `T14-saved-by-keyboard.png` |
| T14.12 | Focus after the sheet closes | returned to the opener | focus is on `<body>` (**BUG 4**) | **FAIL (minor)** | — |
| T14.13 | Escape | closes the sheet | closes | **PASS** | — |
| T14.14 | Console errors across every page visited in every run | none | **0 error-level messages.** All 21 console messages collected across every run are the same repeated Next.js dev warning: *"Detected `scroll-behavior: smooth` on the `<html>` element…"* | **PASS** | — |

Nothing in the AI flow could not be reached or operated with the keyboard. The 28x28 "Remove this item"
buttons are below the 44x44 touch-target guideline, though they are named and operable.

---

## Bugs

### BUG 1 — MEDIUM — Choosing a language just after Settings opens saves one language and leaves the interface in another

**Where:** `frontend/src/app/settings/page.tsx:104` (`handleLanguageChange`) together with whatever
re-applies the account's locale after hydration.

**Reproduction** (reproduced twice, by two different scripts):
1. Put the account in Spanish and reload `/settings`.
2. The switcher paints with **English** highlighted and the page in English. It stays that way for a
   measured **412 ms** after the buttons first exist (switcher rendered 723 ms after `goto`; warm dev
   server, local network — a cold load or a phone on mobile data will be longer).
3. Inside that window, press **Français**. The press verifiably lands on `button[lang="fr"]`
   (`elementFromPoint` confirms it at the moment of the press), and `PUT /auth/user` returns **200**
   with `"locale":"fr"` in the reply.
4. Eight seconds later the interface is **Spanish**, with **Español** highlighted. It stays Spanish
   indefinitely.
5. Only a full page reload shows French.

**What the member sees:** they tap Français, the screen changes to Spanish, and the switcher says
Español. Nothing tells them their choice was in fact saved. The obvious response is to tap again.

**Evidence:** `signoff-screenshots\T12a-race-after-press.png`,
`signoff-screenshots\T12a-race-probe-pressed-fr-got-es.png`; scripts `probe-lang.mjs` (run as
`node probe-lang.mjs fr 0`), `probe-lang-window.mjs`, `t12-redo.mjs`.

**Not a mis-tap.** With the page allowed to settle first, the same press works every time and the
interface is in the chosen language within 2 seconds (`probe-lang.mjs es 3000`).

### BUG 2 — MEDIUM — The language row slides 77–89 px down a second after Settings opens, so a tap aimed at it misses

**Where:** `frontend/src/app/settings/page.tsx:279–297` — the AI-consent row (the `Camera` /
`settings.aiFood` block, added by Phase 11) renders only once `/ai/status` answers, and it sits
**directly above** the language row.

**Measured** (first paint vs 6 s later, no interaction):

| Width | Button widths | Button x | Button y |
|---|---|---|---|
| 390 (phone) | 34 → 34 | 261/298/336 → unchanged | **633 → 710** |
| 768 (tablet) | 79/82/84 → unchanged | 438/522/609 → unchanged | **537 → 626** |
| 1440 (desktop) | 79/82/84 → unchanged | 822/906/993 → unchanged | **577 → 666** |

Horizontal geometry is stable, so the *documented* failure (labels appearing at the `sm` breakpoint and
widening the row, pushing a press onto its neighbour) **does not reproduce in this build**. The shift is
purely vertical, and a point measured at first paint resolves afterwards to the paragraph that has moved
into its place.

In one of five timing samples (press issued ~1 s after the switcher appeared) **no `PUT /auth/user`
happened at all** and the point the press had been aimed at then resolved to a `<p>` — a dead tap. The
other four samples (0, 500, 2000, 4000 ms) produced a 200.

**Severity note:** the worst outcome here is a tap that does nothing, not a wrong language. Combined
with BUG 1 it makes the switcher feel unreliable for the first second or so after the page opens.

**Evidence:** `signoff-screenshots\T12a-geometry-{phone,tablet,desktop}.png`; scripts
`probe-lang-geometry.mjs`, `probe-lang-hydration.mjs`.

### BUG 3 — MEDIUM — The three pickers on the AI review screen have no accessible name at tablet and desktop width

**Where:** `frontend/src/components/ui/Controls.tsx:43–95` (the shared `Select`), reached from
`frontend/src/components/food/ai/AiReviewList.tsx:129` ("Meal") and `:320` ("Which food").

`Select` calls `useId()` and puts that id on the **mobile** sheet-picker button
(`<button id={id} … className={cn(triggerClass, 'sm:hidden')}>`, line 58), and `Field` renders
`<label htmlFor={id}>` pointing at it. The **desktop** `<select>` rendered inside
`<div className="relative hidden sm:block">` (line 73) has **no `id`, no `aria-label` and no associated
`<label>`**. So at `sm` and above, the control that is actually on screen is unnamed and the label
points at a hidden element.

**Reproduction:** open the AI review screen at 768 or 1440 and take an ARIA snapshot of the dialog:

```
  - text: Which food
  - combobox:                     <-- no name
      - option "Egg, whole, cooked, hard-boiled · generic" [selected]
  ...
  - text: Meal
  - combobox:                     <-- no name
      - option "Meal 1" [selected]
```

compared with the same screen at 390:

```
  selects: []
  pickerButtons: [{id: "_r_1_", labelFor: true}, {id: "_r_3_", labelFor: true}, {id: "_r_5_", labelFor: true}]
```

A screen-reader user at a desktop or tablet width hears "combobox, Egg, whole, cooked, hard-boiled"
with nothing saying what it chooses, and "combobox, Meal 1" with nothing saying it is the meal. The
`Weight` and `Date` fields beside them are correctly named (`spinbutton "Weight"`, `textbox "Date"`),
which makes the gap more conspicuous.

This is a shared component, so it affects **every `Select` in the app**, not only the AI flow — but it
is visible three times on one screen here.

**Evidence:** `signoff-screenshots\T14-tablet-review-a11y.png` vs `T14-phone-review-a11y.png`; raw ARIA
snapshots at `…\scratchpad\agent2\a11y-review-snapshot.yml`, `a11y-review-tablet.yml`,
`a11y-review-phone.yml`.

### BUG 4 — LOW — Closing the AI sheet drops keyboard focus to `<body>`

After confirming a meal with the keyboard, `document.activeElement` is `document.body`. A keyboard or
screen-reader user is returned to the top of the document rather than to the "Add with camera, voice or
text" button they opened the sheet from — which took **24 Tab presses** to reach the first time.
Measured in `t14-a11y.mjs`; the same applies after Escape.

### BUG 5 — LOW — Meal slot names stay English in Spanish and French

The review screen's meal picker is correctly labelled "Comida" / "Repas", but its options are
"Meal 1, Snack 1, Meal 2, Snack 2, Meal 3, Snack 3" in every language, and so is the meal heading in the
journal. The slots are seeded per account in `meal_slots.name` as English data, so this is not a missing
translation key — it needs either localised seeds or display-time mapping of the default names.
Visible in `signoff-screenshots\T12b-es-review.png` (the "Comida" dropdown reads "Meal 1").

### OBSERVATION — LOW — The date on the review screen is formatted by the browser's locale, not the app's

The "Fecha"/"Date" control is a native `<input type="date">`, so Chromium formats it with **its own**
locale. In this en-US Chromium the Spanish review screen shows `12/02/2026` for 2 December, which a
Spanish or French reader will read as 12 February. In practice a member whose browser is set to Spanish
would see `02/12/2026`, so this is not clearly a bug — but it does mean the app's language setting has
no influence over that field. Noting it because the memory index records a known, unfixed
date-localisation gap. Visible in `signoff-screenshots\T12b-es-review.png`.

### Checked and NOT a bug

- **"The food database could not be reached…" banner appearing beside matched rows.** Seen on
  `T3a-settled.png`: the warning sits above rows that do have matches and calories. `AiReviewList.tsx:103`
  only shows it when `food_database_unavailable` **and** at least one row has no match at all, and an
  unmatched row renders a different branch with no `<select>` — so the banner was accurate. (USDA was
  genuinely flaky during my live runs; `laravel.log` logged two "unreachable (pool)" warnings.)
- **No service worker registered.** Deliberate: `PwaProvider.tsx:50` skips registration outside
  production. The shipped `sw.js` activates correctly when registered by hand.
- **Macro initials P/C/F.** Correctly localised per language (es `P/C/G`, fr `P/G/L`).
- **"Date", "Total", "kcal" identical to English in es/fr locale files.** Legitimately the same words.

---

## What I could NOT test, and why

1. **A real human voice through a real microphone.** Everything in Test 2 is a Windows text-to-speech
   WAV played through Chromium's fake capture device. Accent, mumbling, background noise, a phone held
   at arm's length, and the trailing half-second where someone says "umm" are all untested. This is the
   single biggest gap in my coverage and it cannot be closed from a headless browser.
2. **The real on-phone camera.** `capture="environment"` hands the camera to the operating system; there
   is no `getUserMedia({video})` in the app for a fake video device to feed. I proved the fake camera was
   live and that the app never asks for it, then drove the file picker instead. Tapping "Take photo" on a
   real Android or iOS device, and whatever the OS camera app returns, is untested.
3. **iOS keyboard behaviour.** The keyboard test models Android, where the layout viewport shrinks and
   the sheet re-centres (PASS). iOS keeps the layout viewport and shrinks only the *visual* viewport. In
   an untouched 390x844 viewport the text box sits at y 684–772 and a typical iOS keyboard covers
   everything below y≈508, so whether the member can see what they are typing depends entirely on
   Safari's own scroll-into-view acting on a `position: fixed`, `max-h-[92dvh]` bottom sheet. No iOS
   device or simulator is available here. **Untested, and a real risk.**
4. **Installing the PWA.** The manifest, its six icons and `sw.js` all check out, and the worker
   activates when registered by hand — but the app does not register it outside production, so the
   actual install prompt (`beforeinstallprompt`), the standalone launch and the offline fallback were
   never exercised. These need a production build.
5. **A real screen reader.** Test 14 reads computed accessible names and Playwright's ARIA snapshot. No
   NVDA, JAWS or VoiceOver was run, so announcement order, live-region behaviour during the loading step,
   and whether the dialog's focus trap works for a screen reader in browse mode are unverified.
6. **What OpenAI retains at their end.** The privacy check covers this app's filesystem, database and
   log. The consent line "not after the request" is a claim about the vendor and is unverifiable here.
7. **Languages other than en/es/fr, and right-to-left.** Only the three shipped locales exist.
8. **Real devices of any kind.** Everything is Chromium with touch emulation at 390x844 and 768x1024.
   No Safari, no Firefox, no physical phone.

---

## Notes on the environment, for whoever verifies this

- **`signoff-b@example.test` had not completed onboarding**, so every route redirected to
  `/auth/onboarding` and nothing could be tested. I walked the four-step wizard through the UI with the
  real mouse and keyboard (`onboarding.mjs`). The stats step was filled with placeholder values (30 for
  each of the three numeric fields) and the goal "Lose weight" / "Sedentary" were chosen; the account's
  `daily_calorie_goal` is therefore 2000 and its body stats are nonsense. None of that affects the AI
  flow, but it is why the account looks odd. `signoff-a@example.test` was already onboarded; the other
  `signoff-*` accounts were not, as of the start of this run.
- **Test data written to `gym_saas_signoff` by my canned runs:** the canned `/analyze` replies name two
  foods with external ids `signoff-a2-0-a` and `signoff-a2-1-a`, so `food_items` now holds
  "Scrambled egg (generic)" and "Toasted white bread (generic)" rows under those ids, and
  `food_log_entries` holds the meals saved from them (plus the real ones from the live photo and voice
  runs). All are for user 5, dated 2026-12-02, in slot 13 ("Meal 1").
- **The account was left in English** and with AI consent still granted.
- No servers were started or stopped, no migrations were run, `.env` was not touched, no git command
  that changes state was run, and no bug was fixed.
- **The working tree changed while I was testing.** `app/Services/Ai/AiGate.php` (10:32 local) and
  `app/Services/Ai/FoodAnalyzer.php` (10:56 local) carry uncommitted edits that are not mine — central
  fixes landing during the pass. **All six live calls ran after both edits** (11:16–11:23 local), so
  every live result reflects the current working tree. My canned runs intercept `/analyze` in the
  browser and never reach PHP, so they are unaffected either way. A verifier re-running this should
  check `git status` first: if those files have moved on again, the live results may not reproduce
  exactly. `.gitignore` and two files under `tests/Feature/Ai/` are also modified; none of it is mine.
- Machine-readable results: `signoff-agent2-t2.json`, `-t3a.json`, `-t3b.json`, `-t12.json`,
  `-t12-redo.json`, `-t13.json`, `-t13b.json`, `-t14.json`, `-t14b.json`, plus the matching
  `-console.json` files, all in this directory.
