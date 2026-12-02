/**
 * Client side of Snap / Say / Type.
 *
 * Types mirror the API exactly. Nothing here invents a number: calories and
 * macros only ever come from a `nutrition_for_estimate` block the server
 * computed from USDA data, or from a food record the member picked.
 */

import api from '@/lib/api';
import { useI18nStore } from '@/store/i18nStore';

export interface AiStatus {
  available: boolean;
  reason: string | null;
  message: string | null;
  consent_required: boolean;
  consent_version: string;
  daily_limit: number;
  daily_remaining: number | null;
}

/** Nutrition scaled by the server to the drafted portion. */
export interface NutritionForEstimate {
  grams: number;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
}

export interface UsdaMatch {
  external_food_id: string | null;
  source: string;
  /**
   * Set when this came from the member's OWN custom foods rather than from
   * FoodData Central. `/food/search` returns both, and the in-review "Search
   * for this food" box shows both, so a row can end up holding one.
   *
   * It changes two things, and getting either wrong is visible to the member:
   * a custom food's nutrition is per SERVING, not per 100 g, and it is logged
   * by its id rather than by sending its figures back to the server.
   */
  food_item_id?: number;
  is_custom?: boolean;
  /**
   * Which half of FoodData Central this came from: a curated generic food, or
   * a supermarket product. Shown in the picker because the names alone do not
   * make it obvious, and the two can differ by several hundred calories for
   * what looks like the same food.
   */
  kind: 'generic' | 'brand';
  name: string;
  brand: string | null;
  serving_qty: number;
  serving_unit: string;
  serving_weight_grams: number | null;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fiber_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  nutrition_for_estimate: NutritionForEstimate;
}

export interface DraftItem {
  label: string;
  quantity_estimate: number;
  unit: string;
  grams_estimate: number;
  confidence: 'low' | 'medium' | 'high';
  /**
   * The top match shares fewer than half its words with the drafted label, so
   * it may well be a different food. Decided server-side with the same
   * tokenising that ranks the matches, rather than re-implemented here.
   */
  match_uncertain?: boolean;
  /**
   * How the food was prepared, as a closed set the server guarantees:
   * raw | cooked | boiled | fried | baked | grilled | unknown.
   *
   * This is what the DATABASE LOOKUP used, not necessarily what the model
   * said — a photo of a plated meal looks an unknown item up as cooked. The
   * review screen shows it read-only, because it decides which database
   * entry the calories come from (chicken is 119 kcal/100 g raw and 165
   * roasted) and the member could not previously see which one they had got.
   */
  preparation?: string;
  usda_matches: UsdaMatch[];
}

export interface Draft {
  source: 'image' | 'audio' | 'text';
  transcript?: string;
  food_found: boolean;
  items: DraftItem[];
  food_database_unavailable: boolean;
  message?: string;
}

/** A draft row once the member has had a chance to correct it. */
export interface ReviewRow {
  /** Stable across re-renders; the label is not unique. */
  id: string;
  label: string;
  grams: number;
  /**
   * Used instead of `grams` when the chosen food is counted in servings — a
   * custom food the member created with no gram weight on it, which is most
   * of them, because that field is optional when you add one.
   *
   * See perServing(): "200 g of My Protein Shake" is not a quantity anyone
   * can act on when the recipe was entered as one glass.
   */
  servings?: number;
  confidence: DraftItem['confidence'];
  /** Carried from DraftItem.match_uncertain; see the note there. */
  uncertain?: boolean;
  /** Carried from DraftItem.preparation; see the note there. Read-only. */
  preparation?: string;
  /**
   * The member has chosen the food on this row themselves.
   *
   * Switches off "Not sure about this one — check it", which is a statement
   * about the match WE picked and stops being true the moment they pick a
   * different one.
   */
  corrected?: boolean;
  matches: UsdaMatch[];
  /** Index into `matches`, or -1 when nothing is chosen yet. */
  chosen: number;
  /** Set when the member picked a food by hand instead of from the draft. */
  manual?: UsdaMatch;
}

export type AiErrorCode =
  | 'ai_disabled'
  | 'ai_not_configured'
  | 'ai_not_enabled_for_user'
  | 'ai_consent_required'
  | 'ai_limit_reached'
  | 'ai_unavailable'
  | 'ai_invalid_response'
  | 'unreadable_upload'
  | 'offline'
  | 'timeout'
  | 'unknown';

export interface AiError {
  code: AiErrorCode;
  message: string;
  /** Present when the server wants the UI to offer manual logging. */
  fallback?: 'manual';
  reason?: string;
}

/**
 * Shrink a photo before upload.
 *
 * A modern phone camera produces 4-12 MB files; the endpoint refuses anything
 * over 5 MB and a member on mobile data should not be made to upload it in any
 * case. The long edge is capped at 1280 rather than at the server's own limit,
 * so the server can be re-tuned without shipping a new frontend.
 *
 * Re-encoding here also means the EXIF block — including GPS — is dropped
 * before the file ever leaves the phone, not just before it leaves our server.
 */
export async function resizeImage(file: File, maxEdge = 1280, quality = 0.8): Promise<File> {
  const bitmap = await createImageBitmap(file).catch(() => null);

  // No createImageBitmap (older Safari): send the original and let the server
  // reject it if it is too big. Better than failing before the member has even
  // seen the feature work.
  if (!bitmap) return file;

  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * scale);
  const height = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return file;

  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close?.();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  );

  if (!blob) return file;

  return new File([blob], 'meal.jpg', { type: 'image/jpeg' });
}

/** Can MediaRecorder capture audio here? Safari and older browsers cannot. */
export function canRecordAudio(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.MediaRecorder !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia
  );
}

/**
 * Turn any thrown value into something with a code the UI can switch on and a
 * sentence a person can read.
 *
 * `fallbackMessage` is used only when the server did not supply one — the
 * server's wording is preferred because it knows which limit was hit.
 */
/**
 * @param tooFastMessage  what to say for a 429 that carries no `code` of its
 *                        own — see the note on the framework throttle below.
 */
export function toAiError(err: unknown, fallbackMessage: string, tooFastMessage?: string): AiError {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { code: 'offline', message: fallbackMessage, fallback: 'manual' };
  }

  const e = err as {
    code?: string;
    name?: string;
    response?: { status?: number; data?: { code?: string; error?: string; fallback?: 'manual'; reason?: string } };
  };

  if (e?.name === 'CanceledError' || e?.code === 'ERR_CANCELED') {
    return { code: 'timeout', message: fallbackMessage, fallback: 'manual' };
  }

  const data = e?.response?.data;

  if (data?.code) {
    return {
      code: data.code as AiErrorCode,
      message: data.error ?? fallbackMessage,
      fallback: data.fallback,
      reason: data.reason,
    };
  }

  /*
   * A 429 WITH NO `code` IS THE FRAMEWORK'S OWN, and it needs saying properly.
   *
   * Our gate sends a body — `ai_limit_reached` with a `reason` of
   * cap_reached, rate_limit or daily_limit — and each of those has wording
   * written for it. Laravel's route throttle does not: it answers
   * `{"message":"Too Many Attempts."}` with no `code` at all, so this
   * function used to fall through to `unknown` and the sheet showed
   * "Something went wrong reading your meal. Nothing was saved."
   *
   * That was the only refusal in the whole feature that did not say what had
   * happened, and it was the one a busy member met first — a tester found it
   * by making ordinary requests to unrelated routes, which all shared one
   * throttle bucket (now fixed in routes/api.php). "Something went wrong"
   * invites an immediate retry, which is the one thing guaranteed to fail.
   *
   * Reported as a rate limit with `reason: 'rate_limit'` so that the error
   * view keeps its "Try again" button — a minute from now it will work.
   */
  if (e?.response?.status === 429) {
    return {
      code: 'ai_limit_reached',
      message: tooFastMessage ?? fallbackMessage,
      fallback: 'manual',
      reason: 'rate_limit',
    };
  }

  return { code: 'unknown', message: fallbackMessage, fallback: 'manual' };
}

export async function fetchAiStatus(): Promise<AiStatus | null> {
  try {
    const res = await api.get('/ai/status');

    return (res.data?.data as AiStatus) ?? null;
  } catch {
    // The entry point stays hidden rather than showing a broken control.
    return null;
  }
}

export async function giveConsent(version: string): Promise<void> {
  await api.post('/ai/consent', { version, accepted: true });
}

type AnalyzeInput =
  | { image: File }
  | { audio: Blob; filename: string; durationSeconds?: number }
  | { text: string };

export async function analyze(input: AnalyzeInput, signal: AbortSignal): Promise<Draft> {
  const form = new FormData();

  if ('image' in input) {
    form.append('image', input.image);
  } else if ('audio' in input) {
    form.append('audio', input.audio, input.filename);

    /*
     * The language the app is in right now.
     *
     * Transcription without it is detected from the audio, and on a short clip
     * the detector weighs the speaker's accent as much as the words: an
     * English member saying "banana" was transcribed as "बनाना।" — the right
     * word in the wrong script. Sending the language removes the guess.
     *
     * Read from the store rather than passed in by the caller. There is only
     * one language the member can be reading the screen in, so making every
     * call site hand it over would add a thing to forget and nothing else.
     */
    form.append('language', useI18nStore.getState().locale);

    /*
     * How long the browser actually recorded for. Transcription is billed by
     * the minute and webm does not carry its duration anywhere cheap to read,
     * so without this the server has to assume the worst and bill every clip
     * as a full minute.
     *
     * Advisory only. The server checks it against the file size and ignores
     * anything implausible — otherwise under-reporting would be a way to pay
     * less and make more calls before the cap bites.
     */
    if (typeof input.durationSeconds === 'number' && input.durationSeconds > 0) {
      form.append('duration_seconds', input.durationSeconds.toFixed(2));
    }
  } else {
    form.append('text', input.text);
  }

  const res = await api.post('/ai/food-log/analyze', form, {
    signal,
    headers: { 'Content-Type': 'multipart/form-data' },
    /*
     * A backstop, not the limit. The sheet's own GIVE_UP_AFTER_MS aborts this
     * request through `signal` at 40 s, and the server gives up before that
     * again — so what remains for this to catch is a connection that stops
     * delivering without either side noticing.
     */
    timeout: 60000,
  });

  return res.data.data as Draft;
}

export interface ConfirmItem {
  grams?: number;
  servings?: number;
  food_item_id?: number;
  // `kind` is excluded with the rest: it tells the member whether a match is
  // a generic food or a packet, which is a display concern. The food record
  // stored in the journal is identified by external_food_id and food_source.
  food?: Omit<UsdaMatch, 'nutrition_for_estimate' | 'source' | 'kind'>;
}

export async function confirm(payload: {
  meal_slot_id: number;
  logged_date: string;
  items: ConfirmItem[];
}): Promise<{ totals: { calories: number; protein_g: number; carbs_g: number; fat_g: number } }> {
  const res = await api.post('/ai/food-log/confirm', payload);

  return res.data.data;
}

/** The food payload the confirm endpoint wants, from a chosen match. */
export function toConfirmFood(match: UsdaMatch): ConfirmItem['food'] {
  return {
    external_food_id: match.external_food_id,
    name: match.name,
    brand: match.brand,
    serving_qty: match.serving_qty,
    serving_unit: match.serving_unit,
    serving_weight_grams: match.serving_weight_grams,
    calories: match.calories,
    protein_g: match.protein_g,
    carbs_g: match.carbs_g,
    fat_g: match.fat_g,
    fiber_g: match.fiber_g,
    sugar_g: match.sugar_g,
    sodium_mg: match.sodium_mg,
  };
}

/**
 * Nutrition for a row at its current weight.
 *
 * USDA figures are per 100 g, so this scales by grams/100 — the same maths the
 * server does, repeated here only so the totals move as the member drags a
 * stepper. What gets SAVED is recomputed server-side from the food record; this
 * is a preview, never the source of a stored number.
 */
/**
 * Is this food counted in servings rather than weighed?
 *
 * A FoodData Central record always carries 100 g of nutrition and a gram
 * weight to convert with. A custom food need not: `serving_weight_grams` is
 * optional when a member creates one, and its calories are then per serving —
 * one glass, one bowl, one of whatever they wrote.
 *
 * Treating such a food as "per 100 g" goes wrong twice over. The review screen
 * showed the member's 250-calorie shake as 250 calories per 100 g and then
 * multiplied it by a weight nobody had entered; and the save was refused with
 * "has no gram weight recorded", which — before the fix in this same change —
 * threw the whole corrected draft away.
 */
export function perServing(food: UsdaMatch): boolean {
  return !food.serving_weight_grams;
}

/** How much of this food the row is logging, in its own units. */
export function rowAmount(row: ReviewRow, food: UsdaMatch): number {
  return perServing(food) ? (row.servings ?? 1) : row.grams;
}

export function rowNutrition(row: ReviewRow): NutritionForEstimate | null {
  const food = row.manual ?? row.matches[row.chosen];
  if (!food) return null;

  /*
   * Servings multiply the figures directly; grams are per 100 g. The two
   * cannot share a factor, because "1" means one whole serving in the first
   * and a hundredth of the nutrition in the second.
   */
  if (perServing(food)) {
    const servings = row.servings ?? 1;
    const per = (v: number | null) => (v === null ? null : Math.round(v * servings * 10) / 10);

    return {
      grams: 0,
      calories: Math.round(food.calories * servings * 10) / 10,
      protein_g: Math.round(food.protein_g * servings * 10) / 10,
      carbs_g: Math.round(food.carbs_g * servings * 10) / 10,
      fat_g: Math.round(food.fat_g * servings * 10) / 10,
      fiber_g: per(food.fiber_g),
      sugar_g: per(food.sugar_g),
      sodium_mg: per(food.sodium_mg),
    };
  }

  const factor = row.grams / 100;
  const at = (v: number | null) => (v === null ? null : Math.round(v * factor * 10) / 10);

  return {
    grams: row.grams,
    calories: Math.round(food.calories * factor * 10) / 10,
    protein_g: Math.round(food.protein_g * factor * 10) / 10,
    carbs_g: Math.round(food.carbs_g * factor * 10) / 10,
    fat_g: Math.round(food.fat_g * factor * 10) / 10,
    fiber_g: at(food.fiber_g),
    sugar_g: at(food.sugar_g),
    sodium_mg: at(food.sodium_mg),
  };
}
