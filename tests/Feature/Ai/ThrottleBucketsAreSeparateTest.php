<?php

namespace Tests\Feature\Ai;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * Each throttled AI route counts its own requests.
 *
 * WHY THIS IS NOT OBVIOUS, and why there was no test for it. Laravel's
 * ThrottleRequests builds its cache key as
 *
 *     $prefix . $this->resolveRequestSignature($request)
 *
 * and for a signed-in request that signature is the user's id and NOTHING
 * ELSE — not the route, not the HTTP method. `$prefix` defaults to an empty
 * string. So every inline `throttle:N,1` in routes/api.php was incrementing
 * ONE counter per member. The numbers looked like three separate budgets and
 * behaved like a single shared one, where the smallest limit wins.
 *
 * Measured on a cold bucket before the fix: one call to /food-log/analyze,
 * then thirteen to /food-log/confirm (whose own limit is 30) — after which
 * /food-log/analyze answered 429 having been called once against a limit of
 * 12, and /consent answered 429 having been called not at all against a limit
 * of 10. Twelve requests to /uploads/image did the same, so a member who
 * uploaded a handful of progress photos was then refused by photo logging and
 * could not even agree to the notice that enables it.
 *
 * It was invisible because the framework's 429 carries no `code`, so the
 * review sheet fell through to "Something went wrong reading your meal" —
 * the only AI refusal in the feature that did not say what had happened.
 *
 * The fix is the third middleware argument: `throttle:12,1,ai-analyze`.
 * These tests fail if anybody removes one.
 */
class ThrottleBucketsAreSeparateTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config([
            'ai.api_key'         => 'sk-svcacct-TESTONLY000000000000000000000000000000000000000',
            'ai.consent_version' => '1',
        ]);

        /* Nothing here should reach the network: every request below is
         * refused by validation or by the throttle, long before a provider. */
        Http::preventStrayRequests();
        Http::fake();
    }

    private function member(): User
    {
        $user = User::factory()->create([
            'email_verified_at' => now(),
            'trial_starts_at'   => now()->subDay(),
            'trial_ends_at'     => now()->addDays(20),
        ]);

        $user->forceFill([
            'ai_features_enabled' => true,
            'ai_consent_at'       => now(),
            'ai_consent_version'  => '1',
        ])->save();

        Sanctum::actingAs($user);

        return $user;
    }

    /**
     * Spending /food-log/confirm's allowance does not spend /analyze's.
     *
     * An empty body is used on purpose: it fails validation with a 422, which
     * proves the request got past the throttle and reached the controller
     * without an analysis being run or anything being written.
     */
    public function test_confirm_requests_do_not_use_up_the_analyze_allowance(): void
    {
        $this->member();

        /* Thirteen is more than /analyze's limit of 12 and fewer than
         * /confirm's limit of 30, so a shared bucket shows up as a 429 on the
         * next /analyze and a separate one does not. */
        for ($i = 0; $i < 13; $i++) {
            $this->postJson('/api/ai/food-log/confirm', [])->assertStatus(422);
        }

        $this->postJson('/api/ai/food-log/analyze', [])
            ->assertStatus(422);
    }

    /** ...nor /consent's, which is the one that locks a member out entirely. */
    public function test_confirm_requests_do_not_lock_a_member_out_of_consenting(): void
    {
        $this->member();

        for ($i = 0; $i < 13; $i++) {
            $this->postJson('/api/ai/food-log/confirm', [])->assertStatus(422);
        }

        /*
         * The worst version of this bug: unable to AGREE to the notice. A
         * member who cannot consent cannot use the feature at all, and the
         * screen told them to "please try again", which also failed.
         */
        $this->postJson('/api/ai/consent', ['version' => '1', 'accepted' => true])
            ->assertOk();
    }

    /**
     * An unrelated feature does not spend the AI allowance either.
     *
     * This is the realistic trigger. Nobody calls /food-log/confirm thirteen
     * times by hand, but uploading a few progress photos, reacting to a few
     * posts and sending a few messages in the same minute is an ordinary
     * couple of minutes in this app — and it used to end with photo logging
     * refusing to work.
     */
    public function test_an_unrelated_upload_route_does_not_spend_the_ai_allowance(): void
    {
        $this->member();

        for ($i = 0; $i < 13; $i++) {
            /* No file attached, so this fails validation — and still counted
             * against the AI routes before the fix. */
            $this->postJson('/api/uploads/image', [])->assertStatus(422);
        }

        $this->postJson('/api/ai/food-log/analyze', [])->assertStatus(422);
        $this->postJson('/api/ai/consent', ['version' => '1', 'accepted' => true])->assertOk();
    }

    /**
     * And the limit on /analyze itself still works.
     *
     * Separating the buckets must not be mistaken for removing the brake:
     * this is the endpoint that spends Kelvin's money.
     */
    public function test_the_analyze_limit_still_bites_at_its_own_threshold(): void
    {
        $this->member();

        for ($i = 0; $i < 12; $i++) {
            $this->postJson('/api/ai/food-log/analyze', [])->assertStatus(422);
        }

        $this->postJson('/api/ai/food-log/analyze', [])->assertStatus(429);
    }
}
