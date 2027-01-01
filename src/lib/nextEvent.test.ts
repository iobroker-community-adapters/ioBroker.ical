import assert from 'node:assert/strict';
import { getDaysUntil, getNextEventChannel, getNextEventObjects } from './nextEvent';

describe('nextEvent', () => {
    it('counts calendar days and not 24 hours', () => {
        const now = new Date(2027, 0, 1, 23, 50);
        assert.equal(getDaysUntil(new Date(2027, 0, 1, 23, 55), now), 0);
        assert.equal(getDaysUntil(new Date(2027, 0, 2, 0, 5), now), 1);
        assert.equal(getDaysUntil(new Date(2027, 0, 8), now), 7);
    });

    it('counts days correctly if the daylight-saving time changes', () => {
        // In Europe these days have 23 and 25 hours
        assert.equal(getDaysUntil(new Date(2027, 2, 29), new Date(2027, 2, 28)), 1);
        assert.equal(getDaysUntil(new Date(2027, 10, 1), new Date(2027, 9, 31)), 1);
    });

    it('creates the parent object before its states', () => {
        assert.equal(getNextEventChannel('My event'), 'events.next.Myevent');
        assert.deepEqual(Object.keys(getNextEventObjects('My event')), [
            'events.next.Myevent',
            'events.next.Myevent.start',
            'events.next.Myevent.days',
        ]);
    });
});
