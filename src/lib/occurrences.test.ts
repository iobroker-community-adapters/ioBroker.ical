import assert from 'node:assert/strict';
import type { VEvent } from 'node-ical';
import { findChangedOccurrence } from './occurrences';

describe('findChangedOccurrence', () => {
    const monday = new Date(2026, 0, 5, 10);
    const tuesday = new Date(2026, 0, 6, 10);
    const wednesday = new Date(2026, 0, 7, 10);
    const event = {
        recurrences: {
            monday: { summary: 'moved to Tuesday', recurrenceid: monday, start: tuesday },
            tuesday: { summary: 'renamed', recurrenceid: tuesday, start: tuesday },
        },
    } as unknown as VEvent;

    it('finds the changed event for a date', () => {
        assert.equal(findChangedOccurrence(event, tuesday)?.summary, 'renamed');
        assert.equal(findChangedOccurrence(event, wednesday), undefined);
        assert.equal(findChangedOccurrence({} as VEvent, monday), undefined);
    });

    it('does not mix up an event that was moved to the date of another changed event', () => {
        assert.equal(findChangedOccurrence(event, monday)?.summary, 'moved to Tuesday');
    });
});
