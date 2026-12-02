<?php

namespace Tests\Feature\Ai;

use App\Models\AiUsageLog;
use App\Models\MealSlot;
use App\Models\User;
use App\Services\UsdaFoodData;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use ReflectionClassConstant;
use Tests\TestCase;

/**
 * The server must run out of time before the browser does.
 *
 * WHY THIS IS A TEST AND NOT A COMMENT. The two numbers live in two languages
 * in two folders, and for most of Phase 11 they disagreed: the browser gave up
 * on an analysis after 30 seconds while the server was allowed 45 for a
 * transcription alone, and then up to 25 more for the call that reads the
 * transcript. Whenever the provider was slow the member was told it had
 * failed, and the server carried on, finished, and billed for an answer that
 * nobody would ever see. It was measured twice in live voice runs on
 * 2 December 2026 and cost $0.000406 of real money that bought nothing.
 *
 * Neither number can be read from the other at run time — one of them is a
 * TypeScript constant — so this reads the browser's out of the component and
 * the lookup's out of the service, and does the arithmetic. Change either side
 * alone and this fails.
 */
class TheServerGivesUpBeforeTheBrowserTest extends TestCase
{
    use RefreshDatabase;

    private const SHEET = 'frontend/src/components/food/ai/AiFoodLogSheet.tsx';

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

    // ------------------------------------------------------------- the numbers

    /** The browser's hard stop, in seconds, read from the component itself. */
    private function browserGivesUpAfter(): float
    {
        $source = file_get_contents(base_path(self::SHEET));

        $this->assertIsString($source, self::SHEET.' is missing — the browser half of this budget cannot be checked');

        $found = preg_match('/const GIVE_UP_AFTER_MS\s*=\s*(\d+)/', $source, $m);

        $this->assertSame(
            1,
            $found,
            'GIVE_UP_AFTER_MS could not be found in '.self::SHEET.'. If it was renamed, this test must be '
            .'pointed at the new name rather than deleted: it is the only thing keeping the server from '
            .'outlasting the browser again.',
        );

        return ((float) $m[1]) / 1000;
    }

    /**
     * The longest the USDA lookup can take, read from the service.
     *
     * It runs AFTER the model answers, inside the same request the member is
     * waiting on, so it is part of what has to fit — and it is pooled, so this
     * is one window for the whole draft rather than one per food.
     */
    private function usdaWorstCase(): float
    {
        $value = static fn (string $name): float => (float) (new ReflectionClassConstant(UsdaFoodData::class, $name))->getValue();

        // 250 ms, the pause between the two pools — see UsdaFoodData.
        return $value('TIMEOUT_FIRST') + 0.25 + $value('TIMEOUT_RETRY');
    }

    /**
     * What the server may spend at the provider in one request.
     *
     * Asserted rather than read, because a missing budget reads as zero and
     * zero would make every sum below pass while nothing whatsoever bounded
     * how long a request could take. That is precisely the state this test
     * exists to prevent, so deleting the budget must fail it, not satisfy it.
     */
    private function serverBudget(): float
    {
        $budget = config('ai.budget.server_seconds');

        $this->assertNotNull(
            $budget,
            'ai.budget.server_seconds is not configured. Without it nothing limits how long one request may '
            .'spend waiting for the provider, and the browser goes back to being the first to give up.',
        );

        return (float) $budget;
    }

    private function timeout(string $kind): float
    {
        return (float) config("ai.timeouts.{$kind}");
    }

    // -------------------------------------------- the budget fits underneath

    public function test_the_voice_path_finishes_before_the_browser_gives_up(): void
    {
        $browser = $this->browserGivesUpAfter();
        $worst   = $this->serverBudget() + $this->usdaWorstCase();

        $this->assertLessThan(
            $browser,
            $worst,
            sprintf(
                'A voice analysis can take %.2fs on the server (%.2fs of provider calls + %.2fs of USDA lookup) '
                .'but the browser stops waiting after %.2fs. The member would be shown a failure while the server '
                .'kept spending.',
                $worst,
                $this->serverBudget(),
                $this->usdaWorstCase(),
                $browser,
            ),
        );
    }

    public function test_the_photo_path_finishes_before_the_browser_gives_up(): void
    {
        /*
         * Photo is one provider call rather than two, so it is the same
         * ceiling — the budget is per request, not per call. Asserted
         * separately because the two paths are what the brief asks about, and
         * because a future change could give the photo path its own budget.
         */
        $browser = $this->browserGivesUpAfter();
        $worst   = $this->serverBudget() + $this->usdaWorstCase();

        $this->assertLessThan($browser, $worst, sprintf(
            'A photo analysis can take %.2fs on the server but the browser stops waiting after %.2fs.',
            $worst,
            $browser,
        ));
    }

    public function test_the_voice_calls_both_fit_inside_one_request_budget(): void
    {
        /*
         * Voice is two sequential provider calls in one request. If their
         * ceilings add up to more than the budget, the second one is silently
         * squeezed — it still cannot overrun, because the budget is enforced
         * at run time, but a member would be cut off mid-analysis on a merely
         * slow day rather than a broken one.
         */
        $both = $this->timeout('transcribe') + $this->timeout('text');

        $this->assertLessThanOrEqual($this->serverBudget(), $both, sprintf(
            'transcribe (%.0fs) + text (%.0fs) = %.0fs, which does not fit in the %.0fs request budget.',
            $this->timeout('transcribe'),
            $this->timeout('text'),
            $both,
            $this->serverBudget(),
        ));
    }

    public function test_the_photo_call_fits_inside_one_request_budget(): void
    {
        $this->assertLessThanOrEqual($this->serverBudget(), $this->timeout('vision'), sprintf(
            'vision (%.0fs) does not fit in the %.0fs request budget.',
            $this->timeout('vision'),
            $this->serverBudget(),
        ));
    }

    public function test_every_call_leaves_room_for_the_shortest_useful_attempt(): void
    {
        /*
         * A budget smaller than one attempt would refuse every call before
         * sending it — correct behaviour, catastrophic as a default.
         */
        $this->assertGreaterThan(
            (float) config('ai.budget.min_attempt_seconds'),
            $this->serverBudget(),
            'the request budget is smaller than the shortest attempt worth making',
        );
    }

    // ------------------------------------------------- and the server obeys it

    private function member(): User
    {
        $user = User::factory()->create([
            'email_verified_at'   => now(),
            'trial_ends_at'       => now()->addDays(20),
            'ai_features_enabled' => true,
            'ai_consent_at'       => now(),
            'ai_consent_version'  => '1',
        ]);

        MealSlot::seedDefaultsFor($user->id);
        Sanctum::actingAs($user);

        return $user;
    }

    public function test_nothing_is_sent_when_there_is_no_time_left_to_answer(): void
    {
        $this->member();
        Http::fake();

        // A budget already spent: whatever happened earlier in the request
        // used it. This is the voice path's second call after a transcription
        // that took everything.
        config(['ai.budget.server_seconds' => 0]);

        $this->postJson('/api/ai/food-log/analyze', ['text' => 'an apple'])
            ->assertStatus(504)
            ->assertJsonPath('code', 'timeout')
            // The way out is still offered, as it is for every AI failure.
            ->assertJsonPath('fallback', 'manual');

        // The point of the whole exercise: no call, so nothing to pay for.
        Http::assertNothingSent();
    }

    public function test_running_out_of_time_is_reported_as_a_timeout_not_an_outage(): void
    {
        $this->member();

        Http::fake(fn () => throw new ConnectionException(
            'cURL error 28: Operation timed out after 12000 milliseconds',
        ));

        $this->postJson('/api/ai/food-log/analyze', ['text' => 'an apple'])
            ->assertStatus(504)
            /*
             * `timeout`, not `ai_unavailable`. The browser has wording for
             * this in all three languages and renders it from the code — see
             * ErrorView. An outage code would have shown a Spanish member the
             * English sentence this API sends.
             */
            ->assertJsonPath('code', 'timeout')
            ->assertJsonPath('fallback', 'manual');
    }

    public function test_a_timeout_still_writes_a_usage_row_and_still_costs_nothing(): void
    {
        $this->member();

        Http::fake(fn () => throw new ConnectionException('cURL error 28: Operation timed out'));

        $this->postJson('/api/ai/food-log/analyze', ['text' => 'an apple'])->assertStatus(504);

        /*
         * Unchanged by this work, and worth pinning: the ledger records the
         * attempt so the cap and the daily count see it, and charges nothing
         * for an answer we never got.
         */
        $log = AiUsageLog::sole();

        $this->assertSame('unavailable', $log->status);
        $this->assertSame(0.0, (float) $log->estimated_cost_usd);
    }

    public function test_a_real_outage_is_still_an_outage(): void
    {
        $this->member();

        Http::fake(['*/responses' => Http::response([], 503)]);

        /*
         * The provider answered, quickly, with "I cannot". That is not a
         * timeout and must not be dressed up as one — the member is told the
         * service is down, which is true and is a different thing to do about
         * it.
         */
        $this->postJson('/api/ai/food-log/analyze', ['text' => 'an apple'])
            ->assertStatus(503)
            ->assertJsonPath('code', 'ai_unavailable');
    }

    public function test_an_image_that_runs_out_of_time_is_still_discarded(): void
    {
        $this->member();

        Http::fake(fn () => throw new ConnectionException('cURL error 28: Operation timed out'));

        $file = UploadedFile::fake()->image('lunch.jpg', 800, 600);
        $path = $file->getRealPath();

        $this->postJson('/api/ai/food-log/analyze', ['image' => $file])
            ->assertStatus(504)
            ->assertJsonPath('code', 'timeout');

        $this->assertFileDoesNotExist($path);
    }
}
