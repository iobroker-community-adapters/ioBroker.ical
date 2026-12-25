import assert from 'node:assert/strict';
import { getPollDelay, normalizeInterval, scheduleToInterval } from './pollInterval';

describe('pollInterval', () => {
    it('limits the configured interval', () => {
        assert.equal(normalizeInterval(45), 45);
        assert.equal(normalizeInterval('60'), 60);
        assert.equal(normalizeInterval(1), 5);
        assert.equal(normalizeInterval(100000), 1440);
        for (const value of [undefined, null, '', 0, -5, 'abc']) {
            assert.equal(normalizeInterval(value), 30);
        }
    });

    it('converts schedules to the same number of downloads per day', () => {
        assert.equal(scheduleToInterval('0,30 * * * *'), 30);
        assert.equal(scheduleToInterval('*/15 * * * *'), 15);
        assert.equal(scheduleToInterval('5/20 * * * *'), 20);
        assert.equal(scheduleToInterval('0 * * * *'), 60);
        assert.equal(scheduleToInterval('14 0 * * *'), 1440);
        assert.equal(scheduleToInterval('0 6-22/4 * * 1-5'), 288);
        assert.equal(scheduleToInterval('30 0 */2 * * *'), 720 / 6);
        assert.equal(scheduleToInterval('* * * * *'), 5);
    });

    it('uses the default interval for unknown schedules', () => {
        for (const value of [undefined, null, '', '@daily', '61 * * * *', '*/0 * * * *', 'a b c d e', '* * *', {}]) {
            assert.equal(scheduleToInterval(value), 30);
        }
    });

    it('spreads the downloads randomly', () => {
        assert.equal(
            getPollDelay(30, false, () => 0),
            30 * 60_000,
        );
        assert.equal(
            getPollDelay(30, false, () => 0.5),
            31.5 * 60_000,
        );
    });

    it('tries again earlier after an error', () => {
        const random = (): number => 0;
        assert.equal(getPollDelay(1440, true, random), 30 * 60_000);
        assert.equal(getPollDelay(5, true, random), 5 * 60_000);
    });
});
