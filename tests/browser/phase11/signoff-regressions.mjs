/**
 * The frontend fixes from the December 2026 sign-off pass, pinned.
 *
 * WHY THIS FILE EXISTS SEPARATELY FROM run.mjs. There is no unit-test runner
 * in `frontend/` — `npm run lint` is eslint and nothing else — so a React fix
 * has nowhere to be a unit test. Every backend fix in this pass got a PHPUnit
 * test; these are the six that could only be proven in a browser, and without
 * them "every fix gets a test" would have been true of half the work.
 *
 * Each check below is a bug that a real tester found by pressing something,
 * and most of them were recorded as WORKING by someone else first. Read the
 * note on each one before changing it.
 *
 * Run:  node tests/browser/phase11/signoff-regressions.mjs
 * Needs the app on :3000 and the API on :8001, and a member account with the
 * AI feature enabled (P11_ACCOUNT, default below).
 *
 * Spends nothing: every analysis is intercepted with page.route, so no
 * OpenAI call is made and no USDA lookup happens.
 */
import {
  APP, browser, context, mouseClick, record, results,
  setLanguage, signIn, strings, typeInto, writeResults,
} from './harness.mjs';

const EMAIL = process.env.P11_ACCOUNT ?? 'signoff-live@example.test';
const PASSWORD = process.env.P11_PASSWORD ?? 'password123';
const t = strings('en');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A draft shaped exactly like the real one, with a top match whose name
 * shares EXACTLY ONE of the label's two words — overlap 0.5, which is the
 * case the old `< 0.5` threshold could never flag.
 */
const HALF_OVERLAP_DRAFT = (confidence) => ({
  success: true,
  data: {
    source: 'text',
    food_found: true,
    food_database_unavailable: false,
    items: [{
      label: 'Snickers bar',
      quantity_estimate: 1,
      unit: 'piece',
      grams_estimate: 52,
      confidence,
      preparation: 'unknown',
      match_uncertain: true,
      usda_matches: [{
        external_food_id: '167975',
        source: 'usda',
        kind: 'generic',
        name: 'Candies, CARAMELLO Candy Bar',
        brand: null,
        serving_qty: 100,
        serving_unit: 'g',
        serving_weight_grams: 100,
        calories: 462,
        protein_g: 5.5,
        carbs_g: 65,
        fat_g: 20,
        fiber_g: 1,
        sugar_g: 58,
        sodium_mg: 110,
        match_score: 4.0,
        nutrition_for_estimate: {
          grams: 52, calories: 240.2, protein_g: 2.9, carbs_g: 33.8,
          fat_g: 10.4, fiber_g: 0.5, sugar_g: 30.2, sodium_mg: 57.2,
        },
      }],
    }],
  },
});

const b = await browser();

/*
 * ENGLISH FIRST, before any group runs.
 *
 * Language now lives on the ACCOUNT, not on the browser, so a previous run
 * that switched to Spanish and then crashed leaves the account in Spanish —
 * and every English selector below then times out, which reads like the app
 * is broken. The language group at the end restores English on its way out;
 * this is the belt to that braces.
 */
{
  const ctx = await context(b, 'desktop');
  const page = await ctx.newPage();
  await signIn(page, EMAIL, PASSWORD);
  await setLanguage(page, 'en');
  await ctx.close();
}

async function journal(viewport = 'desktop') {
  const ctx = await context(b, viewport);
  const page = await ctx.newPage();
  await signIn(page, EMAIL, PASSWORD);
  await page.goto(`${APP}/food-journal`, { waitUntil: 'networkidle' });
  await wait(1500);
  return { ctx, page };
}

/*
 * `tr` defaults to English but must be passed the locale's own strings once
 * the language has been switched — otherwise these look for an English button
 * on a Spanish page and time out, which is a bug in the test rather than in
 * the app, and a confusing one to read.
 */
async function openSheet(page, tr = t) {
  await mouseClick(page, page.locator(`button:has-text("${tr('aiFood.entry.title')}")`).first());
  await wait(900);

  const accept = page.locator(`button:has-text("${tr('aiFood.consent.accept')}")`).first();
  if (await accept.count()) {
    await mouseClick(page, accept);
    await wait(700);
  }
}

async function analyseWith(page, fulfil, tr = t) {
  await page.route('**/ai/food-log/analyze', fulfil);
  await typeInto(page, page.locator('#ai-food-text'), 'a Snickers bar');
  await wait(300);
  await mouseClick(page, page.locator(`button:has-text("${tr('aiFood.choose.analyseText')}")`).first());
}

/** Occurrences of `needle` in `haystack`. */
const countOf = (haystack, needle) => haystack.split(needle).length - 1;

const focusInfo = (page) => page.evaluate(() => {
  const a = document.activeElement;
  return { tag: a?.tagName?.toLowerCase() ?? null, isBody: a === document.body };
});

/* ================================================================
 * 1 — a match sharing half its words is flagged, whatever `confidence` says.
 *
 * The threshold was `overlap(...) < 0.5` and one word of two is exactly 0.5,
 * so it never fired. The review screen warns on
 * `confidence === 'low' || uncertain`, which hid it: the same sentence warned
 * on one run and not the next, depending on what the model felt like saying.
 * `medium` and `high` below are the two values that used to show nothing.
 * ================================================================ */
for (const confidence of ['medium', 'high']) {
  const { ctx, page } = await journal();
  await openSheet(page);
  await analyseWith(page, (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify(HALF_OVERLAP_DRAFT(confidence)),
  }));
  await wait(2500);

  const text = await page.locator('body').innerText();
  record('uncertain-match', `a half-overlap match warns at confidence=${confidence}`,
    text.includes(t('aiFood.review.checkThisOne')) ? 'PASS' : 'FAIL');

  await ctx.close();
}

/* The other direction: a good match must NOT warn, or the warning is wallpaper. */
{
  const { ctx, page } = await journal();
  await openSheet(page);

  const good = HALF_OVERLAP_DRAFT('high');
  good.data.items[0].label = 'fried eggs';
  good.data.items[0].match_uncertain = false;
  good.data.items[0].usda_matches[0].name = 'Egg, whole, cooked, fried';

  await analyseWith(page, (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(good),
  }));
  await wait(2500);

  const text = await page.locator('body').innerText();
  record('uncertain-match', 'a match containing every word does NOT warn',
    text.includes(t('aiFood.review.checkThisOne')) ? 'FAIL' : 'PASS');

  await ctx.close();
}

/* ================================================================
 * 2 — every Select has an accessible name above the `sm` breakpoint.
 *
 * The shared Select put its useId() on the MOBILE sheet-picker button, which
 * is `sm:hidden`. So from `sm` up, the control actually on screen had no id,
 * no <label> and no aria-label, while the visible label pointed at a
 * display:none button. A screen reader announced "combobox, Egg, whole,
 * cooked, hard-boiled" with nothing saying what it chose.
 * ================================================================ */
for (const viewport of ['tablet', 'desktop']) {
  const { ctx, page } = await journal(viewport);
  await openSheet(page);
  await analyseWith(page, (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify(HALF_OVERLAP_DRAFT('high')),
  }));
  await wait(2500);

  const unnamed = await page.evaluate(() => {
    const visible = [...document.querySelectorAll('select')]
      .filter((s) => s.offsetParent !== null);
    return {
      total: visible.length,
      nameless: visible.filter((s) => {
        const label = s.getAttribute('aria-label')
          ?? (s.id ? document.querySelector(`label[for="${s.id}"]`)?.textContent : null);
        return !label || !label.trim();
      }).length,
    };
  });

  record('select-name', `every visible <select> is named at ${viewport}`,
    unnamed.total > 0 && unnamed.nameless === 0 ? 'PASS' : 'FAIL',
    `${unnamed.total} visible, ${unnamed.nameless} nameless`);

  await ctx.close();
}

/* ================================================================
 * 3 — a 429 with no `code` of its own says what happened.
 *
 * Laravel's route throttle answers {"message":"Too Many Attempts."} with no
 * `code`, so the sheet fell through to "Something went wrong reading your
 * meal" — the one refusal in the feature that did not say a limit had been
 * hit, or that waiting would clear it. "Something went wrong" invites an
 * immediate retry, which is the single thing guaranteed to fail.
 * ================================================================ */
{
  const { ctx, page } = await journal();
  await openSheet(page);
  await analyseWith(page, (route) => route.fulfill({
    status: 429, contentType: 'application/json',
    body: JSON.stringify({ message: 'Too Many Attempts.' }),
  }));
  await wait(3000);

  const text = await page.locator('body').innerText();
  record('bare-429', 'a bare 429 is reported as a rate limit, not as "something went wrong"',
    text.includes(t('aiFood.error.tooFast')) ? 'PASS' : 'FAIL');
  record('bare-429', 'and does not show the generic message',
    text.includes(t('aiFood.error.generic')) ? 'FAIL' : 'PASS');
  record('bare-429', 'and keeps a Try again button',
    text.includes(t('aiFood.error.tryAgain')) ? 'PASS' : 'FAIL');
  record('bare-429', 'and still offers manual logging',
    text.includes(t('aiFood.error.logManually')) ? 'PASS' : 'FAIL');

  await ctx.close();
}

/* ================================================================
 * 4 — Try again is offered for the limit that clears in a minute, and not
 *     for the one that clears next month.
 *
 * `ai_limit_reached` covers three waits: cap_reached (next month),
 * daily_limit (tomorrow) and rate_limit (sixty seconds). The error view hid
 * Try again for all three, so the per-minute message said "please wait a
 * moment and try again" and then removed the button that would have.
 * ================================================================ */
for (const [reason, expectRetry] of [['rate_limit', true], ['cap_reached', false]]) {
  const { ctx, page } = await journal();
  await openSheet(page);
  await analyseWith(page, (route) => route.fulfill({
    status: 429, contentType: 'application/json',
    body: JSON.stringify({
      success: false, code: 'ai_limit_reached', reason,
      error: `injected ${reason}`, fallback: 'manual',
    }),
  }));
  await wait(3000);

  const text = await page.locator('body').innerText();
  const hasRetry = text.includes(t('aiFood.error.tryAgain'));

  record('limit-retry', `reason=${reason} ${expectRetry ? 'keeps' : 'hides'} Try again`,
    hasRetry === expectRetry ? 'PASS' : 'FAIL');
  record('limit-retry', `reason=${reason} always offers manual logging`,
    text.includes(t('aiFood.error.logManually')) ? 'PASS' : 'FAIL');

  await ctx.close();
}

/* ================================================================
 * 5 — pressing Cancel is not reported as a failure.
 *
 * cancel() aborted the request and set the step to 'choose'; the abort
 * rejected the awaited promise, and the catch then painted the error view on
 * top — with the TIMEOUT wording, because the give-up timer aborts the same
 * controller. The member changed their mind and the app told them it had been
 * too slow.
 * ================================================================ */
{
  const { ctx, page } = await journal();
  await openSheet(page);

  /* Held open long enough to press Cancel, and well inside the 30s give-up. */
  await analyseWith(page, async (route) => {
    await wait(14000);
    route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(HALF_OVERLAP_DRAFT('high')),
    });
  });

  await wait(1800);
  const cancelButton = page.locator(`button:has-text("${t('common.cancel')}")`).first();

  if (await cancelButton.count()) {
    await mouseClick(page, cancelButton);
    await wait(1500);

    let text = await page.locator('body').innerText();
    record('cancel', 'Cancel does not show the error view',
      text.includes(t('aiFood.error.title')) ? 'FAIL' : 'PASS');
    record('cancel', 'Cancel returns to the chooser',
      text.includes(t('aiFood.choose.analyseText')) ? 'PASS' : 'FAIL');

    /* And it stays that way once the abandoned response would have landed. */
    await wait(14000);
    text = await page.locator('body').innerText();
    record('cancel', 'and the error view does not appear later either',
      text.includes(t('aiFood.error.title')) ? 'FAIL' : 'PASS');
  } else {
    record('cancel', 'Cancel is offered on the loading view', 'FAIL', 'button not found');
  }

  await ctx.close();
}

/* ================================================================
 * 6 — "Log manually instead" actually opens the manual search panel, and
 *     keeps the focus it hands over.
 *
 * Two bugs, one flow. The hand-over set `showAddFood` but not `expanded`,
 * and the panel renders inside the isExpanded block — so from the state the
 * journal really loads in (every slot collapsed) the button closed the sheet
 * and did nothing. Three testers recorded it as present and working.
 *
 * Then the sheet's new focus restore won the race against the search box's
 * own autoFocus and pulled focus back to the button the member had just
 * left — a fix becoming the bug it was meant to fix, pointing the other way.
 * ================================================================ */
{
  const { ctx, page } = await journal();

  const before = await page.locator(`input[placeholder="${t('foodJournal.searchPlaceholder')}"]`).count();
  record('manual-handover', 'the journal loads with no manual search box on screen',
    before === 0 ? 'PASS' : 'FAIL', `${before} found`);

  await openSheet(page);
  await analyseWith(page, (route) => route.fulfill({
    status: 500, contentType: 'application/json', body: '{"message":"boom"}',
  }));
  await wait(3500);

  await mouseClick(page, page.locator(`button:has-text("${t('aiFood.error.logManually')}")`).first());
  await wait(2000);

  const after = await page.locator(`input[placeholder="${t('foodJournal.searchPlaceholder')}"]`).count();
  record('manual-handover', 'Log manually instead opens the manual search panel',
    after > 0 ? 'PASS' : 'FAIL', `${after} found`);

  const focus = await focusInfo(page);
  record('manual-handover', 'and the search box keeps focus rather than the sheet taking it back',
    focus.tag === 'input' ? 'PASS' : 'FAIL', JSON.stringify(focus));

  await ctx.close();
}

/* ================================================================
 * 7 — closing the sheet with nothing to hand over returns focus to the
 *     opener, which is 24 Tab presses from the top of the journal.
 * ================================================================ */
{
  const { ctx, page } = await journal();
  await openSheet(page);

  await page.keyboard.press('Escape');
  await wait(1200);

  const focus = await focusInfo(page);
  record('focus-restore', 'Escape returns focus to the button that opened the sheet',
    !focus.isBody && focus.tag === 'button' ? 'PASS' : 'FAIL', JSON.stringify(focus));

  await ctx.close();
}

/* ================================================================
 * 8 — the preparation the lookup used is shown on the row, read-only, in
 *     every language.
 *
 * It decides which database entry the calories come from — chicken breast is
 * 119 kcal/100 g raw and 165 roasted — and until this was shown a member
 * could see the number without being told which of the two they had got.
 * That was the one thing on the review screen the "you check everything
 * before it is saved" promise did not actually cover.
 *
 * `unknown` renders nothing on purpose: after the server fix it means no
 * preparation was applied to the search at all, so there is nothing to
 * report, and a row reading "counted as not known" would be noise on every
 * banana.
 * ================================================================ */
for (const locale of ['en', 'es', 'fr']) {
  const tl = strings(locale);
  const { ctx, page } = await journal();

  if (locale !== 'en' && !(await setLanguage(page, locale))) {
    record('preparation', `could switch to ${locale}`, 'BLOCKED', 'language switch failed');
    await ctx.close();
    continue;
  }

  await page.goto(`${APP}/food-journal`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await openSheet(page, tl);

  const grilled = HALF_OVERLAP_DRAFT('high');
  grilled.data.items[0].label = 'grilled chicken breast';
  grilled.data.items[0].match_uncertain = false;
  grilled.data.items[0].preparation = 'grilled';
  grilled.data.items[0].usda_matches[0].name =
    'Chicken, broilers or fryers, breast, meat only, cooked, roasted';

  /* A second row the model could not call, to prove `unknown` stays silent. */
  const unknownRow = JSON.parse(JSON.stringify(grilled.data.items[0]));
  unknownRow.label = 'a banana';
  unknownRow.preparation = 'unknown';
  unknownRow.usda_matches[0].name = 'Bananas, raw';
  grilled.data.items.push(unknownRow);

  await analyseWith(page, (route) => route.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify(grilled),
  }), tl);
  await wait(2500);

  const text = await page.locator('body').innerText();

  /* strings() throws on a missing key, so an untranslated locale fails here
   * rather than silently passing against an English fallback. */
  const expected = tl('aiFood.review.preparation', { prep: tl('aiFood.review.prep.grilled') });

  record('preparation', `[${locale}] the row says which preparation was counted`,
    text.includes(expected) ? 'PASS' : 'FAIL', expected);

  /* The WHOLE phrase, not the bare word: the food label on this row is
   * "grilled chicken breast", so counting "grilled" alone counts the label
   * too and this assertion failed on its first run for that reason. */
  record('preparation', `[${locale}] and only on the row that has one`,
    countOf(text, expected) === 1 ? 'PASS' : 'FAIL', `${countOf(text, expected)} occurrence(s)`);

  record('preparation', `[${locale}] an unknown preparation shows no line`,
    text.includes('unknown') || text.includes('Unknown') ? 'FAIL' : 'PASS');

  if (locale !== 'en') {
    record('preparation', `[${locale}] the English wording is not left on screen`,
      text.includes(t('aiFood.review.preparation', { prep: 'grilled' })) ? 'FAIL' : 'PASS');
  }

  await ctx.close();
}

/* ================================================================
 * 9 — when the SERVER gives up, the member reads it in their own language.
 *
 * The server now stops before the browser does, which changes who reports a
 * slow analysis: it used to be the browser aborting its own request, and the
 * browser had wording for that in all three languages. A server failure is
 * rendered from the English sentence the API sends — so had this come back as
 * an ordinary outage, every Spanish and French member would have been shown
 * English.
 *
 * It comes back as `timeout`, the same code the browser uses for its own
 * give-up, and the sheet renders that from the locale file. This is the check
 * that it really does, rather than that it ought to.
 * ================================================================ */
for (const locale of ['en', 'es', 'fr']) {
  const tl = strings(locale);
  const { ctx, page } = await journal();

  /*
   * Switched EVERY time, English included. The group before this one leaves
   * the account in French, so an English case that assumes English finds a
   * French page and times out looking for a button that is on screen in
   * another language — which reads as a broken app rather than as a test that
   * forgot to say what language it wanted.
   */
  if (!(await setLanguage(page, locale))) {
    record('server-timeout', `could switch to ${locale}`, 'BLOCKED', 'language switch failed');
    await ctx.close();
    continue;
  }

  await page.goto(`${APP}/food-journal`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(1200);
  await openSheet(page, tl);

  /* Exactly what AiTimedOut puts on the wire, English prose and all. */
  await analyseWith(page, (route) => route.fulfill({
    status: 504,
    contentType: 'application/json',
    body: JSON.stringify({
      success: false,
      error: 'That took longer than it should have. Nothing was saved — you can log this meal by hand and carry on.',
      code: 'timeout',
      fallback: 'manual',
    }),
  }), tl);

  await page.waitForTimeout(2500);
  const text = await page.locator('body').innerText();

  record('server-timeout', `[${locale}] the member is told it took too long, in ${locale}`,
    text.includes(tl('aiFood.error.timeout')) ? 'PASS' : 'FAIL');

  /* The English the API sent must not be what reaches a translated screen. */
  if (locale !== 'en') {
    record('server-timeout', `[${locale}] the API's English sentence is not shown`,
      text.includes('That took longer than it should have') ? 'FAIL' : 'PASS');
  }

  /* A limit on an optional convenience never closes the food journal. */
  record('server-timeout', `[${locale}] logging by hand is still offered`,
    text.includes(tl('aiFood.error.logManually')) ? 'PASS' : 'FAIL');

  await ctx.close();
}

/* Leave the account in English for whoever runs this next. */
{
  const { ctx, page } = await journal();
  await setLanguage(page, 'en');
  await ctx.close();
}

await b.close();

for (const r of results) {
  console.log(`${r.status.padEnd(5)} [${r.group}] ${r.scenario}${r.detail ? '  — ' + r.detail : ''}`);
}

writeResults('signoff-regressions.json');

const failed = results.filter((r) => r.status === 'FAIL').length;
console.log(`\n${results.length} checks, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
