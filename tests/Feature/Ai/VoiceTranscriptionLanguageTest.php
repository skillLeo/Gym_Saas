<?php

namespace Tests\Feature\Ai;

use App\Models\MealSlot;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as ClientRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * What language the Say flow tells the provider it is listening to.
 *
 * FOUND IN MANUAL TESTING, not by a test. With the app in English, a tester
 * said one word — "banana" — into a real microphone, and the "We heard" line
 * came back as "बनाना।". The word was right and so was the food (banana, raw,
 * 105 kcal); only the script was wrong. Transcription was being left to detect
 * the language itself, and on a clip that short the detector reads the
 * speaker's accent as much as the words.
 *
 * The fix is to stop it guessing: the app already knows which of its three
 * languages the member is using, so it says so. These tests hold that in
 * place, because nothing else would — the bug produced a correct food list,
 * which is all the old tests looked at.
 */
class VoiceTranscriptionLanguageTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'ai.api_key'            => 'sk-svcacct-TESTONLY0000000000000000',
            'ai.consent_version'    => '1',
            'ai.retry.backoff_ms'   => 0,
            'services.usda.api_key' => 'TEST-USDA-KEY',
        ]);

        Http::preventStrayRequests();
    }

    private function member(string $accountLocale = 'en'): User
    {
        $user = User::factory()->create([
            'email_verified_at'   => now(),
            'trial_ends_at'       => now()->addDays(20),
            'ai_features_enabled' => true,
            'ai_consent_at'       => now(),
            'ai_consent_version'  => '1',
            'locale'              => $accountLocale,
        ]);

        MealSlot::seedDefaultsFor($user->id);
        Sanctum::actingAs($user);

        return $user;
    }

    /** Transcription heard $heard, the food model found a banana, USDA has one. */
    private function fakeProvider(string $heard): void
    {
        Http::fake([
            '*/audio/transcriptions' => Http::response(['text' => $heard]),
            '*/responses'            => Http::response([
                'status' => 'completed',
                'output' => [[
                    'type'    => 'message',
                    'content' => [['type' => 'output_text', 'text' => json_encode([
                        'food_found' => true,
                        'items'      => [[
                            'label' => 'banana', 'search_name' => 'banana', 'preparation' => 'raw',
                            'quantity' => 1, 'unit' => 'piece', 'grams' => 118, 'confidence' => 'high',
                        ]],
                    ])]],
                ]],
                'usage' => ['input_tokens' => 300, 'output_tokens' => 90],
            ]),
            '*api.nal.usda.gov*' => Http::response(['foods' => [[
                'fdcId'       => 1105314,
                'description' => 'Bananas, raw',
                'brandOwner'  => null,
                'foodNutrients' => [
                    ['nutrientId' => 1008, 'value' => 89],
                    ['nutrientId' => 1003, 'value' => 1.1],
                    ['nutrientId' => 1005, 'value' => 22.8],
                    ['nutrientId' => 1004, 'value' => 0.3],
                ],
            ]]]),
        ]);
    }

    private function clip(): UploadedFile
    {
        return UploadedFile::fake()->create('clip.webm', 120, 'audio/webm');
    }

    /**
     * One field out of a multipart request body.
     *
     * The transcription endpoint takes multipart/form-data, not JSON, so the
     * client's own `data()` has nothing in it and the body is the only place
     * the fields exist. Each part is a Content-Disposition line, then any
     * further headers the HTTP layer adds (Content-Length, among others), then
     * a blank line, then the value — so the header block is skipped rather
     * than assumed to be absent.
     */
    private function field(ClientRequest $request, string $name): ?string
    {
        $pattern = '/name="'.preg_quote($name, '/').'"\r?\n(?:[^\r\n]+\r?\n)*\r?\n(.*?)\r?\n--/s';

        return preg_match($pattern, $request->body(), $m) === 1 ? $m[1] : null;
    }

    /** What the one transcription request carried. */
    private function transcriptionRequest(): ClientRequest
    {
        $sent = collect(Http::recorded())
            ->map(fn (array $pair) => $pair[0])
            ->filter(fn (ClientRequest $r) => str_contains($r->url(), '/audio/transcriptions'))
            ->values();

        $this->assertCount(1, $sent, 'expected exactly one transcription request');

        return $sent->first();
    }

    // --------------------------------------------- the language is sent

    /**
     * @param  string  $locale  What the app is displaying in.
     * @param  string  $hint    A word that only appears in that language's hint.
     */
    private function assertRecordingIsSentAs(string $locale, string $hint): void
    {
        $this->member('en');
        $this->fakeProvider('a banana');

        $this->postJson('/api/ai/food-log/analyze', [
            'audio'    => $this->clip(),
            'language' => $locale,
        ])->assertOk();

        $request = $this->transcriptionRequest();

        $this->assertSame(
            $locale,
            $this->field($request, 'language'),
            "the transcription request should tell the provider the audio is in '{$locale}'",
        );

        /*
         * And the vocabulary hint in the same language. The provider's own
         * guidance is that the hint must match the speech; an English hint on
         * Spanish audio pulls the transcription back towards English words.
         */
        $this->assertStringContainsString($hint, (string) $this->field($request, 'prompt'));
    }

    public function test_an_english_recording_is_sent_as_english(): void
    {
        $this->assertRecordingIsSentAs('en', 'spoken note describing food');
    }

    public function test_a_spanish_recording_is_sent_as_spanish(): void
    {
        $this->assertRecordingIsSentAs('es', 'nota breve hablada');
    }

    public function test_a_french_recording_is_sent_as_french(): void
    {
        $this->assertRecordingIsSentAs('fr', 'courte note orale');
    }

    public function test_the_language_is_never_left_out_of_the_call(): void
    {
        /*
         * The whole bug in one assertion: a transcription request with no
         * language field is one the provider answers by guessing. The member's
         * account carries the language when an older browser build sends none.
         */
        $this->member('fr');
        $this->fakeProvider('une banane');

        $this->postJson('/api/ai/food-log/analyze', ['audio' => $this->clip()])->assertOk();

        $this->assertSame('fr', $this->field($this->transcriptionRequest(), 'language'));
    }

    public function test_an_unsupported_language_is_refused_before_anything_is_sent(): void
    {
        $this->member('en');

        /*
         * It reaches the provider as a request parameter, so it is checked
         * against the three languages the app speaks rather than forwarded.
         * A code the provider does not know is a 400 — after the member has
         * already spoken, and billed if it got that far.
         */
        $this->postJson('/api/ai/food-log/analyze', [
            'audio'    => $this->clip(),
            'language' => 'hi',
        ])->assertStatus(422)->assertJsonValidationErrors('language');

        Http::assertNothingSent();
    }

    // ------------------------------------------------- what is shown back

    public function test_a_transcript_in_another_script_is_not_shown_back(): void
    {
        $this->member('en');

        // What the tester actually got: the right word, in Devanagari.
        $this->fakeProvider('बनाना।');

        $this->postJson('/api/ai/food-log/analyze', [
            'audio'    => $this->clip(),
            'language' => 'en',
        ])
            ->assertOk()
            // Nothing to read is better than a line of script the member
            // cannot check against what they said.
            ->assertJsonPath('data.transcript', '')
            // The food was still understood, so the food list is still there.
            ->assertJsonPath('data.food_found', true)
            ->assertJsonPath('data.items.0.label', 'banana');
    }

    public function test_accents_are_not_mistaken_for_another_script(): void
    {
        $this->member('fr');

        /*
         * All three languages are written in the Latin alphabet, and the
         * guard above must not eat the parts of it that are not ASCII — a
         * French or Spanish transcript is full of them.
         */
        $heard = 'une crêpe, un œuf poché, des piñas et un açaí';

        $this->fakeProvider($heard);

        $this->postJson('/api/ai/food-log/analyze', [
            'audio'    => $this->clip(),
            'language' => 'fr',
        ])
            ->assertOk()
            ->assertJsonPath('data.transcript', $heard);
    }

    public function test_a_transcript_of_only_numbers_and_punctuation_still_shows(): void
    {
        $this->member('en');

        // No letters at all: nothing that could be the wrong script.
        $this->fakeProvider('200 g, 2 x 50.');

        $this->postJson('/api/ai/food-log/analyze', [
            'audio'    => $this->clip(),
            'language' => 'en',
        ])
            ->assertOk()
            ->assertJsonPath('data.transcript', '200 g, 2 x 50.');
    }
}
