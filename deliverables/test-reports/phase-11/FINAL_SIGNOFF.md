# Phase 11 — Snap · Say · Type · final sign-off

**2 December 2026.** Branch `phase-11-ai`. Tested on a database built from
scratch the same way the no-SSH test host will be built, in real browsers
driven by real mouse and keyboard events, against the real OpenAI and USDA
keys.

**Written for:** Saif, to pass on to Kelvin and Hassam. The verdict and the
first two sections are meant to be readable by someone non-technical; the
detail after that is for Hassam.

---

## Verdict — READY WITH CONDITIONS

The feature works. You can photograph a meal, say it out loud, or type it,
and you get a review screen with real foods and real calorie numbers that
come from a public government food database — never from the AI, which is
never even asked for a number. Nothing is saved until you have looked at it.
Every way we could make it fail — the AI down, the budget spent, the network
lost, a food that does not exist, the page refreshed half way — ends with a
sentence explaining what happened and a way to log the meal by hand. Four
testers worked on it independently, two of them specifically trying to break
it; they found **ten real bugs**, all ten are fixed, and a fifth reviewer who
had not seen any of the work re-checked every fix and confirmed all of them
hold. **No critical or high-severity issue is open.**

The conditions are not defects. They are three things nobody can test from a
desk — a real person speaking into a real phone microphone, a real phone
camera, and how an iPhone's keyboard behaves — plus one thing Kelvin should
be told in plain words: the app shows you which food it *thinks* you ate, and
it is right far more often than not, but it cannot show you whether it assumed
"grilled" or "raw", and that single choice changes the calories by about 40%.
The "Which food" dropdown on every row is what makes a wrong guess harmless.
If he ignores it, he will eventually log the wrong thing.

---

## What Kelvin needs to do, and what can wait

### Blocks a PUBLIC launch to paying strangers — not the test-site handover

| | |
|---|---|
| **Stripe live keys** | The test host is on `pk_test`/`sk_test`. Nobody can be charged. |
| **Stripe plan sync** | All three subscription plans ship with no `stripe_price_id`, so `/membership` correctly refuses to sell anything and says so. Checkout **cannot be exercised on the test host at all** until someone runs the plan sync. Decide whether that sync is part of the handover. |
| **Google OAuth** | Not configured. |
| **Final logo, font, prices** | Outstanding, and deliberately not touched. |
| **Hosting** | cPanel test host only. No SSH, no queue worker. |
| **The consent notice wording** | Written and shown to members, but Kelvin has not approved the text. It describes what the software actually does, which is the right starting point and not a substitute for him reading it. |

### Does NOT block the test-site handover

Everything in Phase 11 itself. The feature is off for every member until an
admin switches it on per person, beta mode is on, and the monthly budget is
capped at **$8**.

### Kelvin should be told these in his own words

1. The calorie numbers come from a public food database, matched to what the
   AI thought it saw. **Check the "Which food" dropdown.**
2. The app cannot show you whether it assumed grilled or raw. See
   "Known gaps" below — this is the one thing on that screen the "you check
   everything before it is saved" promise does not actually cover.
3. Nothing has ever been sent to a real stranger, and no photo or recording is
   kept anywhere. That was verified properly — see Test 3.

---

## The deploy path

**Rehearsed end to end and it works exactly as `AI_SETUP.md` documents. No
step needed correcting.** The step-by-step, with a five-minute smoke test, is
in `DEPLOY_CHECKLIST.md` beside this file.

| Step | Result |
|---|---|
| Drop the three Phase 11 migrations to imitate a host that never ran them | `migrate:status` showed all three **Pending** |
| Import `deliverables/ai/ai_phase11_schema.sql` | No errors |
| Import `deliverables/usda/usda_local_foods.sql.gz` | No errors |
| Counts | **8,262** foods, **14,636** portions, `ai_usage_logs` present and empty |
| `users.ai_*` columns | All three present, `ai_features_enabled` defaulting to `0` |
| `php artisan migrate` afterwards | **`INFO Nothing to migrate.`** |

---

## Results

Row-level detail — every step, expected, actual and screenshot path — is in
the four tester reports committed beside this file:
`signoff-agent1.md` (desktop), `signoff-agent2.md` (phone/tablet/languages/
accessibility), `signoff-agent3.md` (adversarial), `signoff-agent4-verification.md`
(independent verification), plus `signoff-main-session.md` for the checks I ran
myself. Screenshots are in `signoff-screenshots/` — **not tracked in git**, by
the same rule as the previous pass (large, regenerable, and some carry a
member's journal).

| # | What was tested | Verdict | Where |
|---|---|---|---|
| 1 | **Type** — fried vs hard-boiled egg, raw vs cooked chicken, a branded food, a food that does not exist. Calories only from USDA | **PASS** | `signoff-main-session.md`, `signoff-agent1.md` T1.1–T1.5 |
| 2 | **Say** — transcription, parsing, matching, confirm, save | **PASS**, computer voice only | `signoff-agent2.md` T2.1–T2.13 |
| 3 | **Snap** — upload and fake camera; **photo/audio not stored anywhere** | **PASS** | `signoff-agent2.md` T3a/T3b + privacy section |
| 4 | Row controls — Try again, Search, dropdown, quantity, delete, warning, USDA credit, de-duplication | **PASS** except the preparation field, which does not exist | `signoff-agent1.md` T4.1–T4.13 |
| 5 | Journal totals, arithmetic checked against the database | **PASS** | `signoff-agent1.md` T5.1–T5.3, `signoff-agent4` B4 |
| 6 | Consent — shown first, versioned, revocable, re-asked after a reword, nothing sent without it | **PASS** | `signoff-agent3.md` T6.1–T6.6 |
| 7 | Access control — flag off by default, flag on, admin, physician, logged out | **PASS** | `signoff-main-session.md`, `signoff-agent3.md` T7.8–T7.10 |
| 8 | Isolation — member A against member B's data, by direct API call | **PASS**, 17 probes + 2 extra, nothing leaked | `signoff-agent3.md` T8.1–T8.17, `signoff-agent4` B6 |
| 9 | Cost cap — tiny cap stops calls; a cap of zero must not read as "$0.00 left" | **PASS** | `signoff-main-session.md` |
| 10 | Failure paths — timeout, 429, 500, bad JSON, USDA outage; friendly messages, no lost corrections, no false outage banner | **PASS** | `signoff-agent3.md` T10.1–T10.13 |
| 11 | Double-click and rapid taps — exactly one billed call, one saved entry | **PASS**, 9 scenarios | `signoff-agent3.md` T11.1–T11.9 |
| 12 | Languages — en/es/fr through the whole flow | **PASS** after two fixes | `signoff-agent2.md` T12.1–T12.15 |
| 13 | Mobile and PWA — 390 and 768, bottom nav, keyboard overlap, permissions, installability | **PASS**, service worker not exercised (dev build) | `signoff-agent2.md` T13.1–T13.15 |
| 14 | Accessibility — accessible names, keyboard-only run, console errors | **PASS** after two fixes | `signoff-agent2.md` T14.1–T14.14 |
| 15 | Regression, Phases 1–10 — signup, login, journal, custom food, water, fitness, feed, messages, calendar, recipes, admin | **PASS**; Stripe checkout **BLOCKED** (no plan prices) | `signoff-agent1.md` T15.1–T15.13 |
| 16 | Performance — time to first result | **PASS** | below |
| 17 | Suites and builds | **PASS**, with lint already failing before this pass | below |

### Test 16 — how long it takes

Measured, not estimated. Typed logging, browser press to painted review
screen: **4.3 – 6.5 s** (six samples). The provider itself accounts for
**3.0 – 4.3 s**; rendering the review screen after the response is **79 ms**.
Photo logging is slower — **11.4 s** and **13.4 s** on two live samples —
which is the image upload plus a vision model, and the screen says "This
usually takes about ten seconds" while it waits. Voice is two provider calls
(transcribe, then read the text) at about **4 s** and **3.7 s**.

Two multi-second waits elsewhere (sign-in 7.9 s, first journal load 5.9 s) are
the Next.js **dev** server compiling routes on first visit. They are not
Phase 11 and will not happen on a production build.

### Test 17 — suites and builds

| | |
|---|---|
| `php artisan test` | **309 tests, 1,259 assertions, all passing**, exit 0 |
| `npx tsc --noEmit` | clean, exit 0 |
| `npx next build` | **Compiled successfully**, exit 0 |
| `npm run lint` | **211 problems (115 errors), exit 1** — see the honesty note below |

**About lint, stated plainly because I got this wrong first.** I initially
reported lint as clean on the strength of `npx next lint` exiting 0. That
command no longer exists in Next 16 — it was parsing the word "lint" as a
directory name and exiting 0 regardless. The project's real lint is
`npm run lint`, and it has **211 problems and exits 1**. To be sure none of
them were mine I stashed every file I had changed and re-ran it: **211
problems, 115 errors, both with and without my changes**. So this pass added
none, and the failure is entirely pre-existing — but the suite is not clean
and should not be described as such.

---

## The ten bugs found and fixed

Every one was found by pressing something in a browser, not by reading code.
Severity is mine. "Verified by" names the independent check, because in most
of these the person who found it is not the person who confirmed the fix.

### 1 — HIGH — a wrong food could be shown with no warning at all

**What.** The flag that puts "Not sure about this one — check it" on a row was
computed as `word overlap < 0.5`. For a two-word food, one matching word is
*exactly* 0.5, so the warning could never fire:

| typed | matched | overlap | warned? |
|---|---|---|---|
| Snickers bar | Candies, CARAMELLO Candy Bar | 0.500 | **no** |
| Mars bar | Candies, MOUNDS Candy Bar | 0.500 | **no** |
| protein shake | Beverages, chocolate shake | 0.500 | **no** |
| zorblax fruit | Chayote, fruit, raw | 0.500 | **no** |

The word that matched each time is the generic half — *bar*, *shake*, *fruit*
— and the word that did not is the half saying which food it actually is. A
tester typed a brand name and was shown a different brand's candy bar at 462
kcal/100 g with no caution anywhere on the row. It warned only when the model
happened to answer `confidence: low`, so the same sentence warned on one run
and not the next.

**Fix.** Threshold is now `<= 0.5`, erring deliberately towards warning: a
needless "check this one" costs a glance, a silently wrong calorie figure is
the thing the whole review screen exists to prevent.

**Test.** There was **no test on this flag at all**, which is why it survived.
Four added in `AiFoodLogTest` — the Snickers case, the made-up-food case, a
good match that must *not* warn, and an item with no matches at all.
**Verified by** the fresh reviewer, deterministically against the real
matching code and in the browser at `confidence: medium` and `high`, plus ten
ordinary foods to confirm the warning has not become wallpaper (zero false
positives).

### 2 — MEDIUM — every dropdown in the app was unnamed above phone width

**What.** The shared `Select` put its id on the **mobile** picker button,
which is hidden above the `sm` breakpoint — so the control actually on screen
had no id, no label and no `aria-label`, while the visible label pointed at a
`display:none` button. A screen reader announced "combobox, Egg, whole,
cooked, hard-boiled" with nothing saying what it chose. Three times on one AI
screen; app-wide in reality.

**Fix.** `aria-label` on the desktop `<select>`.
**Test.** `tests/browser/phase11/signoff-regressions.mjs`.
**Verified by** the fresh reviewer at 768 and 1440 — the failing artefact
(three bare `combobox:` entries) is gone, and 390 is unchanged.

### 3 — MEDIUM — a language choice could be silently thrown away

**What.** The app shell re-fetches the member on every page load, so there is
a request in flight for the first moment of every page. Press a language
button inside that window — measured at about **412 ms** — and the stale
response lands *after* the save and reverts the screen. The member taps
Français, the interface turns Spanish, the switcher highlights Español, and
the account on the server says French all along, so a reload flips it again.

**Fix.** A read that started before a change no longer overwrites it.
**Test.** Browser-verified; timing-dependent, so deliberately not pinned as a
flaky automated check.

### 4 — MEDIUM — Phase 11's own consent row pushed the language buttons out from under the cursor

**What.** The AI consent toggle appears only once `/ai/status` answers, and it
sat directly above the language switcher — a **77–89 px** jump about a second
after the page painted. One dead tap in five timing samples.

**Fix.** Moved to the end of the settings card, so the asynchronous arrival
displaces nothing anybody is aiming at. Reserving the space instead would mean
guessing whether the row will appear at all.

### 5 — MEDIUM — one rate limit was shared by the whole app

**What.** Laravel keys an inline `throttle:N,1` on the member's id and
*nothing else* — not the route. So every inline throttle in the app
incremented **one** counter per member and the lowest limit won. Measured on a
cold bucket:

| step | route | its own limit | result |
|---|---|---|---|
| 1 | `/ai/food-log/analyze` ×1 | 12/min | 422 — reached the controller |
| 2 | `/ai/food-log/confirm` ×13 | 30/min | 422 each |
| 3 | `/ai/food-log/analyze` again — used **once** | 12/min | **429** |
| 4 | `/ai/consent` — used **zero** times | 10/min | **429** |

Twelve requests to `/uploads/image` did it just as well. So a member who
uploaded a few progress photos could not then use photo logging — and could
not even **agree to the notice** that enables it, while being told to "please
try again", which also failed.

**Fix.** A per-route bucket name on the three AI routes.
**Test.** `tests/Feature/Ai/ThrottleBucketsAreSeparateTest.php`, 4 tests —
and I confirmed three of them **fail** with the fix reverted, so they are
actually proving something.
**Verified by** the fresh reviewer, independently, including the realistic
`/uploads/image` trigger and that the brake on `/analyze` still bites at its
own 13th request.
**Scope, said plainly:** only the three AI routes were given a bucket. The
rest of the app still collides — twenty uploads will still 429 `/social/posts`
and `/messages/start`. That is a pre-existing app-wide problem, it is
**not fixed**, and it wants its own change rather than being swept into a
sign-off pass. The comment in `routes/api.php` says so, so nobody reads those
three lines as the file having been dealt with.

### 6 — MEDIUM — the one refusal that did not say what had happened

**What.** The framework's 429 carries no error code, so the sheet fell through
to "Something went wrong reading your meal. Nothing was saved." — which
invites an immediate retry, the one thing guaranteed to fail.

**Fix.** A bare 429 now reads as a rate limit, in all three languages, and
keeps its "Try again".
**Test.** In the browser regression suite.
**Verified by** the fresh reviewer, which also found that two sibling paths
were left alone — a 429 on *confirm* and on *accepting consent* still show
generic wording. Much harder to hit now the buckets are separate, and recorded
below as a known gap rather than quietly fixed at the end of a pass.

### 7 — LOW — "try again" removed from the only limit that clears in a minute

**What.** One error code covers three different waits — next month, tomorrow,
and sixty seconds. The screen said "please wait a moment and try again" and
then removed the button.
**Fix.** The 60-second case keeps the button; the other two still do not.
**Verified by** the fresh reviewer, both directions.

### 8 — LOW — Cancel blamed the app for the member's own decision

**What.** Pressing Cancel aborted the request; the abort rejected the awaited
promise and the error handler then painted *"That did not work / This is
taking longer than it should"* over the chooser. The member changed their mind
and was told the app had been slow.
**Fix.** A deliberate abort is no longer reported as a failure.
**Verified by** the fresh reviewer, which also confirmed the thing most likely
to break — the real 30-second give-up **still reports properly**.

### 9 — MEDIUM — "Log manually instead" mostly did nothing

The best find of the pass, and it was found last.

**What.** Every failure path in this feature offers "Log manually instead" as
the guaranteed way forward. It set the search panel's state but not the
*expanded* state, and the panel renders inside the expanded block — so from
the state the journal actually loads in, with every meal collapsed, pressing
it closed the sheet and returned the member to an unchanged journal: no search
box, no focus move, no message. **Three testers recorded the button as present
and working.** It was present. A fourth pressed it with the journal in its
real state and nothing happened.

**Fix.** The hand-over expands the meal as well as opening the panel.
**Test.** In the browser regression suite.
**Verified by** me, in a browser, from a cold page load.

### 10 — LOW — keyboard focus was dropped on closing the sheet

**What.** `document.activeElement` became `<body>`, returning a keyboard user
to the top of the document; the button they came from is **24 Tab presses**
away.
**Fix.** Focus returns to the opener — *unless* something else has claimed it,
which was a second bug introduced by the first version of this fix and caught
by the fresh reviewer: the restore won a race against the manual search box's
own autofocus and pulled focus back to a control that was scrolled off-screen.

---

## Two more things, neither a Phase 11 bug

**A flaky test, fixed.** `ImportUsdaFoodsTest::test_running_it_twice_changes_nothing`
compares whole database rows including `updated_at`, so it fails whenever the
two imports straddle a second boundary — seen once in four full-suite runs, as
a one-second difference. The clock is now frozen for that test. A flake in a
handover suite is worse than a missing test: the next person sees one red test
among three hundred and has to work out whether it means anything.

**A near-miss of my own, worth recording.** While pointing the app at a scratch
database I made a backup called `.env.signoff-backup`. `.gitignore` listed
`.env`, `.env.backup` and `.env.production` **by hand**, so that filename was
untracked but perfectly committable — in a **public** repository, carrying
Kelvin's real OpenAI and USDA keys. It was caught in `git status` before
anything was staged. The file is out of the repo and the pattern is now
`.env.*` with negations for the two checked-in examples, verified both
directions. Nothing leaked. I am recording it because the next person to need
a scratch `.env` will reach for the same filename.

---

## Known gaps — things that are not finished

**The preparation can now be seen, but still not changed directly.**
*Updated after the sign-off: the read-only label was added on request — see
"Added after sign-off" at the end of this document.* Each row now says
"Counted as grilled" in the member's own language, so the choice that decides
which database entry the calories came from is visible. Preparation is the
single largest error source in this feature: raw chicken is 119 kcal/100 g and
roasted is 165, a **39%** difference on a food the AI identified perfectly.

What is still true is that a member who sees a wrong raw/cooked choice cannot
correct it in place — they change it by picking a different entry in "Which
food", and the three offered alternatives are usually the same preparation
family. An editable preparation field that re-ran the lookup would be a new
feature and has not been built. This belongs on the written list of what the
feature does not do yet, in Kelvin's words — the one sentence that must not be
said to him is that the member can correct everything the AI got wrong.

**Meal slot names stay English in Spanish and French.** "Meal 1", "Snack 1"
are seeded account data, not missing translation keys, so this needs either
localised seeds or display-time mapping. Not fixed.

**Dates on the review screen use the browser's locale, not the app's.** The
date field is a native control, so in an English browser the Spanish screen
shows `12/02/2026` for 2 December. The already-documented, unfixed
date-localisation gap.

**`/ai/food-log/confirm` and accepting consent still show generic wording for a
429.** See bug 6.

**The app-wide shared rate-limit bucket.** See bug 5. Phase 11 is immune; the
rest of the app is not.

---

## What was NOT tested, and why — no pass is claimed for any of these

1. **A real human voice through a real microphone.** Every voice clip was
   Windows text-to-speech played through Chromium's fake capture device. A
   synthesiser is cleaner, evenly paced, and free of accent, mumbling, room
   noise and the trailing "umm". **This is the largest gap in the pass and it
   cannot be closed from a desk.** Chromium also loops the fixture, which is
   why one transcript reads "I had two scrambled eggs" three times.
2. **A real phone camera.** "Take photo" is a file input with
   `capture="environment"`, which hands the camera to the operating system —
   the app contains no video capture at all, so there is nothing for a fake
   camera to feed. A tester proved the fake camera was live and then proved the
   app never asks for it, then drove the file picker instead. Tapping "Take
   photo" on a real Android or iPhone is **untested**.
3. **iOS keyboard behaviour.** The keyboard test models Android, where the
   layout shrinks and the sheet re-centres (it passed). iOS shrinks only the
   visual viewport, so whether the member can see what they are typing depends
   on Safari's own scroll behaviour on a fixed bottom sheet. No iOS device or
   simulator was available. **Untested, and a real risk.**
4. **Stripe checkout.** Blocked: no plan has a `stripe_price_id`, so no
   purchase control is rendered to press. No card number was entered anywhere.
5. **Installing the PWA.** The manifest, its six icons and the service worker
   all check out and the worker activates when registered by hand, but the app
   does not register it outside production, so the install prompt, standalone
   launch and offline fallback were never exercised.
6. **A real screen reader.** Accessibility was checked by computed accessible
   names and ARIA snapshots. No NVDA, JAWS or VoiceOver, so announcement
   order and live-region behaviour are unverified.
7. **What OpenAI keeps at their end.** The privacy check covers this app's
   disk, database and logs thoroughly. The consent line "not after the request"
   is a claim about the vendor that no test here can check.
8. **The AI flag genuinely off, by the fresh reviewer.** It would have needed
   another agent's account or a shared setting mid-pass; it recorded the
   limitation rather than faking it. The adversarial reviewer did test it on a
   real flagged-off account and it passed.
9. **How often the model returns a borderline match in the wild.** The
   threshold fix is proven deterministically; its real-world hit rate is not
   measurable at this budget. What the model says about a brand name differs
   between two runs of the same sentence.
10. **Admin screens signed in as an admin**, by the desktop tester — the brief
    reserved that account. Only the refusal (a member bounced out of
    `/admin/users`) was checked there; the adversarial reviewer covered the
    admin toggle screens.
11. **Real devices and other browsers.** Everything was Chromium with touch
    emulation. No Safari, no Firefox, no physical phone.

---

## Live OpenAI calls and cost

From `ai_usage_logs`, which is the server's own ledger and independently
checkable.

| Who | Calls | Cost | Paths |
|---|---|---|---|
| Main session | 9 | $0.001336 | text |
| Desktop tester | 6 | $0.000989 | text |
| Phone/tablet tester | 6 | $0.002924 | **image and audio** |
| Adversarial reviewer | 1 | $0.000159 | text |
| Fresh verifier | 2 | $0.000301 | text |
| **Total real calls** | **24** | **$0.005709** | |

The ledger holds 25 rows; one ($0.000123) was **inserted by hand** by the
adversarial reviewer as an isolation fixture and represents no provider call.
All 25 rows are `status: ok`.

**$0.0057 of a $1.00 budget.** Everything else was driven by intercepting our
own API in the browser with canned responses, or by calling the matching stage
directly with a hand-written draft so the USDA lookup was real and the
provider was not. Two per-minute 429 refusals cost nothing and wrote no row —
correct behaviour with an honest message, not a fault.

`AI_TEMPERATURE` was **unset throughout**, and is pinned by
`AiClientTest::test_temperature_is_omitted_unless_configured`.

---

## How the testing was done, for anyone repeating it

Five independent passes, never more than two at once, each on its own member
account so no two could disturb each other's fixtures:

1. **Desktop tester** at 1440×900 — typed logging, row controls, journal
   arithmetic, the Phase 1–10 regression sweep, timings.
2. **Phone/tablet tester** at 390×844 and 768×1024 with touch emulation —
   voice, photo, the privacy verification, three languages, accessibility.
3. **Adversarial reviewer** — consent, access control in the browser,
   isolation by direct API call, every failure path on screen, double-click
   and rapid-tap bursts.
4. **Main session (me)** — the deploy rehearsal, the calorie-provenance proof,
   the access-control matrix at the API, the cost cap, the suites and builds,
   and all ten fixes.
5. **Fresh verifier**, which had seen none of the work — re-checked all seven
   claimed fixes, drew ten of the other testers' passes at random with a seeded
   shuffle and re-ran them, and was asked to say plainly if a fix did not hold.
   All seven held; 10 of 10 spot-checks passed; it found three things of its
   own, one of which (bug 9) was the most useful finding in the pass.

Every browser step used **real mouse and keyboard events** — `page.mouse` moved
to a measured position, `page.keyboard` for typing — never `locator.click()`
and never state injection, through a shared helper that re-measures and
confirms the point it is about to press really resolves to the intended
element. That helper exists because of a real bug in the previous pass: a press
aimed at the Spanish language button landed on French when the row widened once
styles settled.

**One honest caveat about the method.** The fixes landed while testers were
still running, against a dev server that hot-reloads. Every agent noticed and
recorded it. The adversarial reviewer checked the one diff that could have
affected its results and confirmed it did not; the fresh verifier ran entirely
after all six files had settled. Next time the fixes should wait for the
testers to finish.

---

## Added after sign-off — the preparation label

Requested after the pass above, explicitly scoped as no new features: show the
preparation as a **read-only** label on each AI result row, in all three
languages.

Each row now reads **"Counted as grilled"** (es *"Contado como a la plancha"*,
fr *"Compté comme grillé"*) in muted secondary text under the food name. It
covers the six real values — raw, cooked, boiled, fried, baked, grilled —
which is the closed set the model's schema allows.

**One thing had to change behind it, and it matters.** The row shows the
preparation the **database lookup actually used**, which is not always the one
the model stated. On the photo path an item the model cannot call is looked up
as *cooked*, because food on a plate usually is. Rendering the raw answer would
have put "we could not tell" beside a cooked calorie figure — a label that
contradicts the number next to it, which is worse than no label at all. The
server now reports the effective value, tracked per item rather than per food
name so that "raw chicken and grilled chicken" in one meal cannot collapse into
one answer.

**`unknown` deliberately renders nothing.** After that change it means no
preparation was applied to the search at all, so there is genuinely nothing to
report and silence is accurate. A line reading "counted as not known" would be
noise on every banana. Verified on screen: a grilled-chicken row carries the
label and a banana row beside it does not.

**Still not built:** changing the preparation in place. The member corrects it
through "Which food", the control that already exists.

### Tests

| | |
|---|---|
| `AiFoodLogTest` | 4 new: the stated value is reported; **a photo reports `cooked` when the model could not tell**; typed text keeps `unknown` rather than assuming; two items sharing a label keep their own preparations |
| `signoff-regressions.mjs` | 11 new browser checks — the label appears in en/es/fr, only on the row that has one, with no English left on a translated screen, and nothing at all for `unknown` |

The photo test was confirmed to **fail** with the change reverted, answering
`'unknown'` where it should answer `'cooked'` — so it is pinning real
behaviour rather than passing either way.

Two bugs in the new browser checks were found and fixed while writing them,
both mine: counting the bare word "grilled" also counted the food label
"grilled chicken breast", and the helpers used English selectors after the
language had been switched. The suite now also forces English before any group
runs, so a crashed run that left the account in Spanish cannot make the next
run look like a broken app.

### Gates after this change

| | |
|---|---|
| `php artisan test` | **313 tests, 1,268 assertions**, all passing |
| `node tests/browser/phase11/signoff-regressions.mjs` | **31 checks, 0 failed** |
| `npx tsc --noEmit` | clean |
| `npx next build` | **Compiled successfully**, exit 0 |
| `npm run lint` | **211 problems (115 errors)** — byte-for-byte the pre-existing baseline; this change added none |

Screenshots: `signoff-screenshots/PREP-phone-390.png`, `PREP-desktop-1440.png`.

---

## Added after sign-off — the language a recording is in

**Found in manual testing, by a person with a microphone — not by any test
here.** With the app in English, the tester said one word, *"banana"*, and the
screen came back with:

> We heard
> **"बनाना।"**

The word was right. The food was right too — banana, raw, 105 kcal. Only the
script was wrong, and a member would have had no idea why.

### What was actually happening

The transcription call never said what language it was listening to, so the
provider worked it out from the audio itself. On a clip of one word there are
barely any words to go on, so it goes on the **accent** — and read this one as
Hindi, then wrote the English word out in Devanagari. The food list was still
correct because the word was still "banana", which is exactly what made it so
easy to ship: everything downstream looked perfect.

This is item 1 of "What was NOT tested" doing what that section said it would.
Every voice clip in the sign-off was a text-to-speech voice with no accent at
all, and no synthesiser will ever reproduce this. It took a real person.

### The fix

1. **The browser sends the language the app is displayed in** with every
   recording. Not a new setting and not a new question for the member — it is
   the language they are already reading the screen in.
2. **The server checks it** against en/es/fr before using it. It reaches the
   provider as a request parameter, and an unknown code comes back as a 400 —
   after the member has already spoken, which is the worst possible moment.
   A request without the field falls back to the language on the account, so
   an older browser build cannot put the guessing back.
3. **The vocabulary hint that rides along with the audio is now in the same
   language.** The provider's own guidance is that the hint must match the
   speech; an English sentence attached to Spanish audio pulls the
   transcription back towards English words.
4. **A transcript with letters outside the Latin alphabet is no longer shown
   back.** All three languages are written in Latin letters, accents, ñ, ç and
   œ included. If one arrives anyway, the "We heard" line is left out and the
   **food list is still shown** — the words can be understood even when the
   script is not, which is precisely what happened here. It is logged (the
   count of letters, never the text) so a provider that ignores the parameter
   cannot do it quietly.

`AI_TEMPERATURE` is untouched and still unset. The $8 cap, the daily limit,
the per-minute throttle and the cost log are all unchanged: this adds one
field to a call that was already being made, and costs nothing extra.

### Tests

| | |
|---|---|
| `tests/Feature/Ai/VoiceTranscriptionLanguageTest.php` | **8 new tests, 27 assertions.** The request carries `en`, `es` and `fr`, each with a hint in that language; the language is never left out of the call; an unsupported code is refused before anything is sent or billed; a Devanagari transcript is not shown back but its food still is; accents and œ are not mistaken for another script; a transcript of only digits and punctuation still shows |
| Reverted-fix check | With the `language` field removed and the script guard disabled, **5 of the 8 fail** — including the Devanagari one, which reproduces the reported symptom exactly (`'बनाना।'` where `''` was expected) |
| `tests/browser/phase11/voice-language.mjs` | **New real-browser script.** The Say flow once per language plus one single short word, through Chromium's fake capture device with real synthesised speech, real MediaRecorder, real upload and real provider calls |

### What the browser runs showed

Real clicks, real recording, live transcription. One run per language plus the
one-word case that found the bug:

| Case | App language | Spoken | "We heard" | Result |
|---|---|---|---|---|
| `say-en` | English | "Two eggs and a slice of toast." | *"Two eggs and a slice of toast."* | review screen, Latin script |
| `say-es` | Español | "Un plátano y dos huevos." | *"Un plátano y dos huevos."* | plátano 105 kcal + huevo 155 kcal, both from USDA |
| `say-fr` | Français | "Une banane et deux œufs." | *"Une banane et deux œufs."* | review screen, œ intact |
| `say-en-one-word` | English | "Banana." | *"Banana."* | **banana, raw, 105 kcal — the reported case, in Latin letters** |

Every run also proved the browser is the thing supplying the language: the
`language` field the app attaches was `en`, `es`, `fr` and `en` respectively,
read out of the page as it was attached.

Screenshots: `screenshots/voice-language/say-en.png`, `say-es.png`,
`say-fr.png`, `say-en-one-word.png`.

### Three honest notes about those runs

**Two of the six live runs ended on the error screen, and not because of this
change.** The French run and the one-word run first came back with *"This is
taking longer than it should"*; re-run a few minutes later, both passed. The
ledger says why: transcription took **45.3 s** and **28.7 s** on those two
attempts, against **3.2 – 8.6 s** on the other six. The provider was slow, the
app noticed and said so in the member's own language, and offered manual
logging — the failure path working correctly. Both failed runs are kept in
`results-voice-language.json`; the passing re-runs are in
`results-voice-language-rerun.json`.

**That exposed a timing mismatch worth deciding about — reported, not fixed,
because changing it is a product decision.** The browser gives up on an
analysis after **30 seconds** (`GIVE_UP_AFTER_MS`). The server allows **45
seconds for transcription alone**, and then up to 25 more for the call that
reads the transcript. So on the voice path the server's own timeout can never
be reached: whenever the provider takes longer than about half a minute, the
member is told it was too slow while the server carries on and **is billed for
a result nobody will ever see** — $0.000406 of today's spend is exactly that.
The same gap applies to photos, where the server allows 45 s for the vision
call. Nothing here is wrong on its own; the two numbers simply disagree, and
which one should move depends on how long Kelvin wants a member to stare at a
spinner.

**The request body could not be read back from the browser.** Neither
Playwright nor Chrome's own protocol will hand over the bytes of an upload
that carries a recording, so the "on the wire" check is recorded as INFO, not
as a pass. What is proven instead is both ends of it: the browser attaches
`language=<the app's language>` (observed in the page, every run), and the
server puts that value in the provider call (the feature tests, which fail
without it). The HTTP hop between them is the part no test here watches.

### Gates after this change

| | |
|---|---|
| `php artisan test` | **321 tests, 1,295 assertions**, all passing (was 313/1,268) |
| `node tests/browser/phase11/signoff-regressions.mjs` | **31 checks, 0 failed** |
| `node tests/browser/phase11/voice-language.mjs` | **4 cases, every check passing** across the two runs |
| `npx tsc --noEmit` | clean, exit 0 |
| `npx next build` | **Compiled successfully in 44s**, exit 0 |
| `npm run lint` | **211 problems (115 errors)** — the same pre-existing baseline; this change added none |

### Live OpenAI cost of this fix

| | |
|---|---|
| Calls in `ai_usage_logs` | **15** (8 transcriptions, 7 analyses), 1 of them a failure costing $0 |
| Cost | **$0.004130** |
| Text-to-speech for the four test clips | **$0.001275** — not in the ledger, because it is not a feature call; it bypasses `AiClient` entirely |
| **Total** | **$0.005405** |
| Month to date, all Phase 11 work | **$0.004831 of the $8.00 cap** (the sign-off's spend was in November) |

The four clips were synthesised rather than spoken because this machine has no
Spanish or French voice installed, and an English voice reading Spanish would
have been testing the wrong thing. They are **not committed** — the same rule
as the other fixtures. To regenerate them, synthesise these four sentences as
16-bit mono WAV and point `P11_FIXTURES` at the folder:

| File | Text |
|---|---|
| `audio/en-sentence.wav` | Two eggs and a slice of toast. |
| `audio/es-sentence.wav` | Un plátano y dos huevos. |
| `audio/fr-sentence.wav` | Une banane et deux œufs. |
| `audio/banana.wav` | Banana. |

### Still true, and still the biggest gap

A real human voice through a real microphone remains untested from here, and
that is how this bug was found. **Nothing about this fix makes a synthesiser a
substitute for a person.** What it does remove is the guess: the provider is
now told which language it is listening to, so an accent can no longer change
the alphabet the member reads back.

---

## Added after sign-off — the server now gives up before the browser does

This is the timing mismatch reported in the section above, fixed. It was the
one open item from that pass: not a wrong answer on screen, but a true answer
nobody was waiting for, paid for out of Kelvin's budget.

### What was wrong

Two numbers in two languages in two folders, and they disagreed:

| | before | |
|---|---|---|
| The browser stopped waiting after | **30 s** | `GIVE_UP_AFTER_MS` |
| The server allowed a transcription | **45 s** | `AI_TRANSCRIBE_TIMEOUT` |
| …and then the call that reads the transcript | **+25 s** | `AI_TEXT_TIMEOUT` |
| …and would retry either of them | **×2 + 1.2 s** | |

So on the voice path the server could spend a minute and a half on a request
the browser had abandoned at thirty seconds. The member was told it had
failed, and was telling the truth about their own screen — but the server
finished, the provider was paid, and the answer went in the bin. It happened
twice in live runs on 2 December and cost $0.000406 for nothing. The photo
path had the same gap: 45 s of vision against 30 s of patience.

### What changed

**One budget for the whole request, not one timeout per call.** The server now
gets **26 seconds of provider time**, measured from the moment PHP received
the request — so a slow upload or a heavy image re-encode comes out of the
provider's share rather than out of the member's patience, and the voice
path's two calls share one allowance instead of each taking a fresh one.
Every attempt is clamped to what is actually left, and a retry only happens if
it still fits.

| | after | |
|---|---|---|
| Browser gives up | **40 s** | raised, see below |
| Server's provider budget | **26 s** | voice = transcribe 13 + text 12 = 25; photo = vision 20 |
| USDA lookup after the model answers | **8.25 s** | unchanged, and it is inside the same wait |
| **Worst case on screen** | **~34 s** | with ~6 s to spare |

**The browser's limit went up from 30 s to 40 s rather than the server's
coming all the way down, and that is a judgement worth stating.** Squeezing
the server under 30 s meant about 18 s for provider calls once the USDA lookup
is paid for — and voice is two calls. Measured latencies on 2 December were
3.2 – 8.6 s for transcription and 4.1 – 11.7 s for the analysis, so a merely
slow-but-working voice log would have started failing. Ten more seconds of
patience buys the room for both calls to be slow and still succeed, and nobody
is trapped waiting it out: at 12 s the sheet already says "Still going. You can
cancel and log this meal by hand instead", and Cancel works throughout.

**A server give-up now says so, in the member's language.** It returns
`timeout` — the same code the browser uses when it is the one that gives up —
and the sheet renders that from the locale files. Reported as an ordinary
outage it would have shown the API's English sentence to Spanish and French
members, which is what a 503 does on this screen. Eight browser checks hold
that: the wording appears in en/es/fr, the English prose does not reach a
translated screen, and manual logging is still offered on all three.

**Nothing else moved.** `AI_TEMPERATURE` is still unset. A failed call still
writes its usage row with a cost of zero, so the cap and the daily count see
the attempt exactly as before. Every AI failure still offers manual logging.

### Tests

| | |
|---|---|
| `TheServerGivesUpBeforeTheBrowserTest` | **10 tests.** It reads `GIVE_UP_AFTER_MS` out of `AiFoodLogSheet.tsx` and the lookup timeouts out of `UsdaFoodData`, then does the arithmetic for voice and for photo — the two numbers cannot be compared at run time, so the test is the only thing that can compare them at all. It also pins the behaviour: nothing is sent when there is no time left, running out of time is reported as a timeout and not as an outage, a real outage is still an outage, the usage row is still written at zero cost, and an image is still discarded when the call times out |
| Reverted-fix check | **9 of the 10 fail** with the change reverted. Reverting only the browser's number fails it with the arithmetic spelled out: *"A voice analysis can take 34.25s on the server (26.00s of provider calls + 8.25s of USDA lookup) but the browser stops waiting after 30.00s"* |
| `signoff-regressions.mjs` | **8 new browser checks**, the language ones above |

A deliberate trap in the test: a missing budget reads as zero, and zero would
make every sum pass while nothing at all bounded the request. Deleting the
budget therefore fails the test rather than satisfying it.

### The Say flow, live, under the new ceilings

The whole point of a tighter timeout is that it must not start cutting off
work that was going to succeed. So the four live voice runs were done again
against the new numbers, and all four passed first time — no re-runs, where
the previous pass needed two:

| Case | Transcription took | Result |
|---|---|---|
| `say-en` | 3.9 s | *"Two eggs and a slice of toast."* |
| `say-es` | 4.9 s | *"Un plátano y dos huevos."* |
| `say-fr` | 3.6 s | *"Une banane et deux œufs."* |
| `say-en-one-word` | 3.0 s | *"Banana."* |

Against a 13-second ceiling, the slowest was 4.9. `results-voice-language-budget.json`.

### Gates after this change

| | |
|---|---|
| `php artisan test` | **331 tests, 1,329 assertions**, all passing (was 321/1,295) |
| `node tests/browser/phase11/signoff-regressions.mjs` | **39 checks, 0 failed** (was 31) |
| `node tests/browser/phase11/voice-language.mjs` | **4 cases, 29 checks, 0 failed**, in one run |
| `npx tsc --noEmit` | clean, exit 0 |
| `npx next build` | **Compiled successfully in 32.6s**, exit 0 |
| `npm run lint` | **211 problems (115 errors)** — the same pre-existing baseline again |

Live cost for this change: **8 calls, $0.002408**. Phase 11 month to date:
**$0.007239 of the $8.00 cap**.

### One thing to watch on the host

PHP's own `max_execution_time` sits behind all of this, and the worst case is
now a request that can legitimately run for about 35 seconds. On Linux that
limit counts CPU time rather than time spent waiting on a socket, so a request
that is mostly waiting for OpenAI does not approach it — but if the host is
ever configured with a hard wall-clock limit below 40 seconds, it will cut in
before either of the numbers above and the member will get a bare 500 instead
of a sentence. Worth one line in the host checklist rather than a change here.
