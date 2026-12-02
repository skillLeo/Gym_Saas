/**
 * The Say flow in each language, through a real microphone device.
 *
 *   node tests/browser/phase11/voice-language.mjs
 *
 * WHY THIS EXISTS. A tester with the app in English said one word — "banana" —
 * into a real microphone and was shown 'We heard "बनाना।"'. Transcription was
 * detecting the language from the audio, and on a clip that short it reads the
 * speaker's accent as much as the words. The app now tells the provider which
 * of its three languages the member is in.
 *
 * The feature test (tests/Feature/Ai/VoiceTranscriptionLanguageTest.php) proves
 * the request carries the language. This proves the other half: that the
 * BROWSER is the thing supplying it, from the language the member actually has
 * the interface in, and that what comes back onto the screen is readable.
 *
 * REAL AUDIO, REAL CALLS. The clip is fed through Chromium's fake capture
 * device, so MediaRecorder, the upload and the provider are all genuine — the
 * language detector cannot be faked into misbehaving, and a mock of it would
 * only be testing my own opinion of what it does.
 *
 * P11_FIXTURES must point at a folder with audio/en-sentence.wav,
 * audio/es-sentence.wav, audio/fr-sentence.wav and audio/banana.wav. Without
 * them this says BLOCKED rather than reporting a pass it did not earn.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  ACCOUNTS, FIXTURES,
  browser, context, record, writeResults,
  mouseClick, signIn, shot, wait, strings,
  openAiSheet, settled, setLanguage,
} from './harness.mjs';

/** The seeded development password, read from the seeder — this file is public. */
const PASSWORD = (() => {
  const src = readFileSync('database/seeders/AdminUserSeeder.php', 'utf8');
  const m = src.match(/Hash::make\('([^']+)'\)/);
  if (!m) throw new Error('could not read the seeded password from AdminUserSeeder.php');
  return m[1];
})();

const audio = (name) => join(FIXTURES, 'audio', name);

/*
 * One case per language, plus the single short word that found the bug.
 *
 * `record` is how long the recording runs for. The clips are one utterance
 * each and are fed with %noloop, so the rest of the recording is silence —
 * which is what a member's own clip sounds like after they stop talking.
 */
const CASES = [
  { id: 'say-en', locale: 'en', clip: 'en-sentence.wav', record: 5000, said: 'two eggs and a slice of toast' },
  { id: 'say-es', locale: 'es', clip: 'es-sentence.wav', record: 5000, said: 'un plátano y dos huevos' },
  { id: 'say-fr', locale: 'fr', clip: 'fr-sentence.wav', record: 5000, said: 'une banane et deux œufs' },
  { id: 'say-en-one-word', locale: 'en', clip: 'banana.wav', record: 2500, said: 'banana' },
];

/** Letters that are not part of the Latin alphabet, accents included. */
function nonLatinLetters(text) {
  return [...text].filter((c) => /\p{L}/u.test(c) && !/\p{Script=Latin}/u.test(c));
}

/**
 * Watch for the analyse POST and keep the bytes it put on the wire.
 *
 * TWO THINGS HAD TO BE LEARNED THE HARD WAY HERE, and both of them produced a
 * confident FAIL about a request that was perfectly correct:
 *
 *  1. Playwright's own `request.postDataBuffer()` returns null when the body
 *     carries a Blob, which an audio recording is. It is not an empty body;
 *     it is a body Playwright does not hand over.
 *  2. CDP will hand it over — but only while it still has it. Asking after
 *     the review screen had arrived, twenty seconds later, failed every time;
 *     asking the moment the request is seen works. So the read is fired from
 *     inside the listener and the answer is kept for later.
 */
function watchTheWire(cdp) {
  const seen = { requested: false, body: null, error: null };

  cdp.on('Network.requestWillBeSent', (e) => {
    if (e.request.method !== 'POST' || !e.request.url.includes('/ai/food-log/analyze')) return;

    seen.requested = true;
    cdp.send('Network.getRequestPostData', { requestId: e.requestId })
      .then(({ postData }) => { seen.body = postData; })
      .catch((err) => { seen.error = err.message.split('\n')[0].slice(0, 90); });
  });

  return seen;
}

/**
 * Record what the app attaches to a form, in the page, as it attaches it.
 *
 * The belt to the CDP braces above. Reading the bytes on the wire is the
 * better evidence and is tried first, but whether Chromium still holds the
 * body of an upload is not something this test controls — so the fields the
 * application itself attached are also captured, in the one place that cannot
 * be unavailable. `append` is wrapped, not replaced: every call still goes
 * through to the real one, so nothing about the request changes.
 */
async function recordFormFields(ctx) {
  await ctx.addInitScript(() => {
    window.__appended = [];
    const real = FormData.prototype.append;
    FormData.prototype.append = function (name, value, filename) {
      try {
        window.__appended.push([name, typeof value === 'string' ? value : `<${value?.type || 'blob'}>`]);
      } catch { /* never let the instrument break the page */ }
      return filename === undefined ? real.call(this, name, value) : real.call(this, name, value, filename);
    };
  });
}

/** One multipart field out of those bytes. */
function fieldOf(seen, name) {
  if (!seen.body) return null;

  const m = seen.body.match(new RegExp(`name="${name}"\r?\n(?:[^\r\n]+\r?\n)*\r?\n(.*?)\r?\n--`, 's'));

  return m ? m[1] : null;
}

async function runCase(c) {
  const t = strings(c.locale);

  if (!FIXTURES || !existsSync(audio(c.clip))) {
    record(c.id, `the Say flow in ${c.locale}`, 'BLOCKED', `missing fixture ${c.clip}`);
    return;
  }

  /*
   * A browser per clip: the fake audio device is a launch flag, so a different
   * recording means a different browser. %noloop stops Chromium repeating the
   * utterance for as long as the microphone is open.
   */
  const b = await browser({
    args: [
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      `--use-file-for-fake-audio-capture=${audio(c.clip)}%noloop`,
    ],
  });

  try {
    const ctx = await context(b, 'desktop', { permissions: ['microphone'] });
    await recordFormFields(ctx);
    const page = await ctx.newPage();

    /* What the browser actually puts on the wire, watched from the protocol. */
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');

    const wire = watchTheWire(cdp);

    await signIn(page, ACCOUNTS.member, PASSWORD);

    if (!(await setLanguage(page, c.locale))) {
      record(c.id, `the interface is switched to ${c.locale}`, 'FAIL', 'the language switcher did not take');
      return;
    }
    record(c.id, `the interface is switched to ${c.locale}`, 'PASS');

    if ((await openAiSheet(page, t)) === 'absent') {
      record(c.id, `the Say flow in ${c.locale}`, 'BLOCKED', 'AI entry point missing');
      return;
    }

    const speak = page.locator(`text=${t('aiFood.choose.speak')}`);
    if ((await speak.count()) === 0) {
      record(c.id, 'the Speak button is there', 'FAIL', 'MediaRecorder gate closed');
      return;
    }

    await mouseClick(page, speak);
    await wait(1200);
    const listening = (await page.locator('body').innerText()).includes(t('aiFood.choose.recordingHint'));
    record(c.id, 'recording starts and says so', listening ? 'PASS' : 'FAIL');

    await wait(c.record);
    await mouseClick(page, page.locator(`text=${t('aiFood.choose.stopRecording')}`));

    const where = await settled(page, t, 90000);
    record(c.id, 'ends somewhere a member can act on', where === 'review' || where === 'nofood' ? 'PASS' : 'FAIL', where);
    await shot(page, 'voice-language', c.id);

    /* --------------------------------- what the browser told the server */

    /* What the application attached, from inside the page. */
    const appended = await page.evaluate(() => window.__appended ?? []).catch(() => []);
    const attached = (appended.find(([k]) => k === 'language') ?? [])[1] ?? null;

    record(
      c.id,
      `the app attaches language=${c.locale} to the recording`,
      attached === c.locale ? 'PASS' : 'FAIL',
      attached === null
        ? `no language field — attached: ${appended.map(([k]) => k).join(', ') || 'nothing'}`
        : `attached "${attached}"`,
    );

    /* And the same thing again from the bytes that left the browser. */
    const sent = fieldOf(wire, 'language');
    record(
      c.id,
      'it is in the request body on the wire',
      sent === c.locale ? 'PASS' : sent === null ? 'INFO' : 'FAIL',
      sent !== null
        ? `sent "${sent}"`
        : wire.error
          ? `body not readable from the protocol: ${wire.error}`
          : wire.requested
            ? 'no language field in the body'
            : 'no analyse request was seen at all',
    );

    /* ------------------------------------------ what is shown on screen */

    if (where === 'error') return;

    const heard = page.locator(`p:text-is("${t('aiFood.review.heard')}") + p`).first();

    if ((await heard.count()) === 0) {
      record(c.id, 'the transcript is shown back', 'FAIL', 'no "We heard" line');
      return;
    }

    const text = (await heard.innerText()).replace(/[“”"]/g, '').trim();
    record(c.id, 'the transcript is shown back', text !== '' ? 'PASS' : 'FAIL', JSON.stringify(text));

    const strays = nonLatinLetters(text);
    record(
      c.id,
      'the transcript is in Latin script',
      strays.length === 0 ? 'PASS' : 'FAIL',
      strays.length === 0 ? '' : `not Latin: ${strays.join('')}`,
    );

    /*
     * Did it hear the words, not merely something in the right alphabet?
     * One content word is enough — this is a transcription check, not an
     * accuracy benchmark, and the model is allowed to punctuate and
     * capitalise as it likes.
     */
    const wanted = c.said.split(' ').filter((w) => w.length > 3);
    const got = wanted.filter((w) => text.toLowerCase().includes(w.toLowerCase()));
    record(
      c.id,
      `it heard what was said ("${c.said}")`,
      got.length > 0 ? 'PASS' : 'INFO',
      `${got.length} of ${wanted.length} words: ${JSON.stringify(text)}`,
    );
  } catch (e) {
    record(c.id, `the Say flow in ${c.locale}`, 'FAIL', e.message.split('\n')[0].slice(0, 140));
  } finally {
    await b.close();
  }
}

/* The account is left in whatever language the last case used, which would
 * meet the next person as a broken app. Put it back. */
async function backToEnglish() {
  const b = await browser();
  try {
    const page = await (await context(b, 'desktop')).newPage();
    await signIn(page, ACCOUNTS.member, PASSWORD);
    const ok = await setLanguage(page, 'en');
    record('cleanup', 'the account is left in English', ok ? 'PASS' : 'FAIL');
  } catch (e) {
    record('cleanup', 'the account is left in English', 'FAIL', e.message.split('\n')[0].slice(0, 140));
  } finally {
    await b.close();
  }
}

/* --------------------------------------------------------------- the run */

/* `node … voice-language.mjs say-en` runs one case, for when only one of them
 * needs looking at again. No arguments runs all four. */
const only = process.argv.slice(2);
const chosen = only.length
  ? CASES.filter((c) => only.includes(c.id) || only.includes(c.locale))
  : CASES;

for (const [index, c] of chosen.entries()) {
  /*
   * The per-minute limit is four AI calls per member, and a Say run makes two
   * (transcribe, then analyse the transcript). Two runs back to back therefore
   * sit exactly on it, and a third inside the same minute would be refused —
   * which would look like a broken flow rather than the throttle working.
   */
  if (index > 0) await wait(45000);

  console.log(`\n--- ${c.id} (${c.locale}, ${c.clip}) ---`);
  await runCase(c);
}

await backToEnglish();

/* P11_RESULTS keeps a re-run of one case from overwriting the file a full run
 * wrote, so a retry is added to the record rather than replacing it. */
const { fail } = writeResults(process.env.P11_RESULTS ?? 'results-voice-language.json');
process.exit(fail > 0 ? 1 : 0);
