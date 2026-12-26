import assert from 'node:assert/strict';
import { getActiveEnd, getCountdownDelay, getUpdateDelay } from './nextUpdate';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe('nextUpdate', () => {
    const now = new Date(2026, 10, 21, 12, 0, 0);
    const occurrence = (start: number, end: number): { event: { start: Date; end: Date } } => ({
        event: { start: new Date(now.getTime() + start), end: new Date(now.getTime() + end) },
    });

    it('waits for the next start or end of an event', () => {
        const events = [occurrence(-HOUR, 20 * MINUTE), occurrence(10 * MINUTE, 30 * MINUTE)];
        assert.equal(getUpdateDelay(events, now, false), 10 * MINUTE + 1);
        assert.equal(getUpdateDelay(events.slice(0, 1), now, false), 20 * MINUTE + 1);
    });

    it('handles events which start or end right now and ignores past events', () => {
        assert.equal(getUpdateDelay([occurrence(0, 5 * MINUTE)], now, false), 1);
        assert.equal(getUpdateDelay([occurrence(-MINUTE, 0)], now, false), 1);
        assert.equal(getUpdateDelay([occurrence(-MINUTE, -1)], now, false), HOUR);
    });

    it('keeps events without duration active for one minute (#639)', () => {
        const { event } = occurrence(0, 0);
        assert.equal(getActiveEnd(event).getTime(), now.getTime() + MINUTE);
        assert.equal(getActiveEnd(occurrence(0, 1000).event).getTime(), now.getTime() + 1000);
        assert.equal(getUpdateDelay([occurrence(0, 0)], now, false), 1);
        assert.equal(getUpdateDelay([occurrence(-1, -1)], now, false), MINUTE);
        assert.equal(getUpdateDelay([occurrence(-MINUTE - 1, -MINUTE - 1)], now, false), HOUR);
    });

    it('checks at midnight and at least once an hour', () => {
        assert.equal(getUpdateDelay([], now, false), HOUR);
        assert.equal(getUpdateDelay([], new Date(2026, 10, 21, 23, 45, 0), false), 15 * MINUTE);
        assert.equal(getUpdateDelay([], new Date(2026, 9, 25, 23, 45, 0), false), 15 * MINUTE);
    });

    it('updates the remaining time of running events only if it is shown', () => {
        const events = [occurrence(-HOUR, 20 * MINUTE)];
        assert.equal(getUpdateDelay(events, now, true), MINUTE / 2 + 1);
        assert.equal(getUpdateDelay(events, now, false), 20 * MINUTE + 1);
    });

    it('finds the exact time at which the rounded remaining time changes', () => {
        const text = (left: number): number | undefined =>
            [DAY, HOUR, MINUTE].map(unit => Math.round(left / unit)).find((v, i) => v >= 1 || i === 2);
        for (const left of [3 * DAY, 1.2 * DAY, 14 * HOUR, 11 * HOUR, 45 * MINUTE, 29 * MINUTE, 90_000]) {
            const delay = getCountdownDelay(left);
            assert.ok(delay > 0);
            assert.equal(text(left - delay + 1), text(left), `${left} before`);
            assert.notEqual(`${text(left - delay)}`, `${text(left)}`, `${left} after`);
        }
    });
});
