import assert from 'node:assert/strict';
import type { VEvent } from 'node-ical';
import { findChangedOccurrence, getChangedOccurrencesOutside } from './occurrences';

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

describe('getChangedOccurrencesOutside', () => {
    const day = (date: number): Date => new Date(2026, 0, date, 10);
    const changed = (summary: string, original: number, start: number): VEvent =>
        ({ summary, recurrenceid: day(original), start: day(start) }) as unknown as VEvent;
    const past = changed('moved from the past', 5, 12);
    const inside = changed('moved inside', 11, 12);
    const later = changed('moved from later', 30, 13);
    const excluded = changed('excluded', 6, 12);
    const event = {
        // node-ical stores events with a time twice
        recurrences: { '2026-01-05': past, '2026-01-05T09:00:00.000Z': past, inside, later, excluded },
        exdate: { '2026-01-06': day(6) },
    } as unknown as VEvent;

    it('returns every changed event once if its original date is before or after the time window', () => {
        assert.deepEqual(getChangedOccurrencesOutside(event, day(10), day(17)), [past, later]);
    });

    it('returns nothing without changed events', () => {
        assert.deepEqual(getChangedOccurrencesOutside({} as VEvent, day(10), day(17)), []);
    });
});
