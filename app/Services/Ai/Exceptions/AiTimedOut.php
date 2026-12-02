<?php

namespace App\Services\Ai\Exceptions;

/**
 * The provider had our request and did not answer in the time it was given.
 *
 * SEPARATE FROM AiUnavailable ON PURPOSE, though it extends it so that
 * anything catching an outage still catches this. "Not responding" and "did
 * not answer fast enough" are different facts, and the member is told the
 * second one in their own language: the browser already has wording for a
 * request that ran out of time, in all three languages, and reporting this
 * with the same code is what puts it on screen. Before that, a server-side
 * give-up arrived as a generic outage and the English sentence from PHP was
 * shown to Spanish and French members.
 *
 * 504, not 503: a gateway that waited and gave up, which is exactly what
 * happened.
 */
class AiTimedOut extends AiUnavailable
{
    public function code(): string
    {
        /*
         * The same code the browser uses when IT is the one that gives up, so
         * the member reads one honest sentence either way — see AiErrorCode in
         * frontend/src/lib/aiFoodLog.ts and ErrorView in AiFoodLogSheet.tsx.
         */
        return 'timeout';
    }

    public function status(): int
    {
        return 504;
    }

    public function clientMessage(): string
    {
        return 'That took longer than it should have. Nothing was saved — you can log this meal by hand and carry on.';
    }
}
