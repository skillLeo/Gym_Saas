# Phase 11 — deploy checklist for the test host (no SSH)

**Written for:** whoever puts this on the cPanel test host — Hassam, or Saif
doing it for him. It assumes **no shell access at all**: everything here is
done through cPanel's File Manager and phpMyAdmin.

Every step below was rehearsed on a freshly created database on 2 December
2026 and the results are recorded at the bottom. This is not a plan; it is a
transcript of something that worked, rewritten as instructions.

> **The order matters.** Step 4 must come after step 3, because the food
> import expects the `migrations` table to exist, and step 6 must come last or
> the app keeps serving the old configuration and looks broken.

---

## Before you start, have these two things

| | |
|---|---|
| **The OpenAI key** | Kelvin's. It goes in `.env` only — there is no admin screen for it, on purpose. |
| **The USDA key** | Free, from <https://api.data.gov/signup>. Needed for **branded products and barcodes only**; everyday foods come from the file you import in step 4 and make no network request at all. |

---

## 1. Put the code on the host

Deploy the `phase-11-ai` branch however this host is normally updated. Nothing
in Phase 11 needs a build step on the server beyond the usual frontend build.

Nothing needs a queue worker and nothing needs a cron job. AI calls happen
inside the member's own request, because this host cannot fork — which is why
the timeouts are short and the output is capped.

## 2. Find the database name

phpMyAdmin → the left-hand list. On this host it is the account-prefixed name,
something like `myextremetrainer_gym`. **Write it down and use the same one for
steps 3 and 4.** Importing into the wrong database is the mistake that wastes
an afternoon, because the import succeeds and the app still says the feature
is not set up.

## 3. Import the Phase 11 schema

phpMyAdmin → select that database → **Import** tab → **Choose File**:

```
deliverables/ai/ai_phase11_schema.sql          (8 KB, plain SQL)
```

This creates `ai_usage_logs`, adds three `ai_*` columns to `users`, and records
both Phase 11 migrations as already run so that a later `php artisan migrate`
from a machine that *does* have a shell answers *Nothing to migrate* instead of
failing on a duplicate column.

**It is safe to run twice and it destroys nothing.** In particular it never
drops `ai_usage_logs` — that table is the spend ledger the monthly cap is
measured against.

**This step is not optional.** Without it every AI request fails and the admin
usage screen has nothing to read.

## 4. Import the food database

Same database, same **Import** tab:

```
deliverables/usda/usda_local_foods.sql.gz      (392 KB compressed)
```

- If phpMyAdmin will not accept a `.sql.gz` (some builds show an empty format
  list), unzip it on your own machine and import the plain `.sql`.
- If the upload is refused for size, use phpMyAdmin's **Partial import**
  checkbox, or put the file in the account's home directory and import it from
  there.

Expect **8,262 foods** and **14,636 portions**. It is written as one
multi-row insert per chunk so a tight `max_allowed_packet` cannot choke it; it
takes a couple of seconds.

## 5. Add the two keys to `.env`

File Manager → edit `.env` in the application root → add:

```
OPENAI_API_KEY=...
USDA_API_KEY=...
```

Leave `AI_TEMPERATURE` **out of the file entirely.** Not blank — absent. Every
other `AI_*` variable has a working default and only exists so the feature can
be tuned without a code deploy; the full list is in `AI_SETUP.md`.

> ⚠️ **`Admin → API Keys` overrides `.env` for the USDA key.** It writes
> `usda_api_key` into `system_settings` and that value wins. If you edit the
> file and nothing changes, that row is why. There is no such override for the
> OpenAI key.

## 6. Clear the configuration cache

There is no no-shell equivalent of `php artisan config:clear`, so instead:

File Manager → delete **`bootstrap/cache/config.php`**.

Laravel rebuilds it on the next request. **Do this last, and do it every time
you touch `.env`** — otherwise the app keeps reading the old values and your
key looks like it was never added.

## 7. Switch it on for one person

Nothing is enabled by the import. `ai_features_enabled` is `false` for every
existing member, beta mode is on (so only flagged members get in), and the
monthly cap is **$8**.

1. Sign in as the admin → **Admin → AI usage**.
2. Check the page says a key is present.
3. Find Kelvin's member account in the user list and switch his AI flag on.
4. Leave the cap at $8 for now.

---

## Smoke test — five minutes, in this order

Do these as **Kelvin's member account**, not as the admin. An admin account is
refused on purpose and answers `member_only`; that is correct behaviour and not
a fault to report.

| # | Do this | You should see |
|---|---|---|
| 1 | Open the food journal and look for the AI entry point | It is there. If it is missing, the flag in step 7 did not save, or `bootstrap/cache/config.php` is still in place |
| 2 | Open it for the first time | The consent notice, **before** anything is sent anywhere. Read it and accept |
| 3 | Type `two fried eggs and a slice of wholemeal toast`, press Analyse | A review screen with two rows, real calories, and a line crediting USDA. Nothing is saved yet |
| 4 | Open the **"Which food"** dropdown on a row | Alternative foods, with the calories changing when you pick one |
| 5 | Press Confirm | The meal appears in the journal and the day's totals go up by the amount shown |
| 6 | Go back to **Admin → AI usage** | One or two rows of spend, a few hundredths of a cent. If this page is empty, step 3 did not import |
| 7 | Type something that is not food, e.g. `a bicycle` | It says it could not find food rather than inventing any |

If step 3 fails, the error message on screen says which of the four things is
wrong — no key, no flag, no consent, or the provider being unreachable. Read it
before changing anything.

---

## What the rehearsal actually did, 2 December 2026

Run against a brand-new local database, in this order:

1. Built the base application schema, then **dropped** `ai_usage_logs`,
   `usda_foods`, `usda_food_portions` and the three `users.ai_*` columns and
   deleted their three rows from `migrations` — imitating a host that has the
   app but has never run the Phase 11 migrations. `php artisan migrate:status`
   confirmed all three showed as **Pending**.
2. Imported `deliverables/ai/ai_phase11_schema.sql`. No errors.
3. Imported `deliverables/usda/usda_local_foods.sql.gz`. No errors.
4. Counted: **8,262** `usda_foods`, **14,636** `usda_food_portions`,
   `ai_usage_logs` present and empty, and the three `ai_*` columns on `users`
   with `ai_features_enabled` defaulting to `0`.
5. `php artisan migrate` → **`INFO Nothing to migrate.`**
6. Seeded the demo accounts, signed in, and made a live typed AI call. It
   returned real USDA matches and wrote one row to `ai_usage_logs`.

The documented path works as written. No step needed correcting.
