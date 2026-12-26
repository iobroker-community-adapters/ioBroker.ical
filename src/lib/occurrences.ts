import type { VEvent } from 'node-ical';

/**
 * Find the changed event (moved, renamed, ...) for one date of a recurring event.
 *
 * @param event recurring event
 * @param start original start of the occurrence
 * @returns the changed event or undefined if this occurrence was not changed
 */
export function findChangedOccurrence(event: VEvent, start: Date): VEvent | undefined {
    const recurrences = Object.values(event.recurrences ?? {}) as VEvent[];
    return recurrences.find(changed => changed.recurrenceid?.getTime() === start.getTime());
}

/**
 * Get the changed events whose original date is outside of the time window. The recurrence rule is only evaluated
 * inside of the window, so an event that was moved into the window from outside would be missing otherwise.
 *
 * @param event recurring event
 * @param from start of the time window
 * @param to end of the time window
 * @returns every changed event once, without the dates that are excluded from the series
 */
export function getChangedOccurrencesOutside(event: VEvent, from: Date, to: Date): VEvent[] {
    // node-ical stores the same event with several keys
    const recurrences = new Set(Object.values(event.recurrences ?? {}) as VEvent[]);
    return [...recurrences].filter(
        ({ recurrenceid: original }) =>
            original && (original < from || original > to) && !isExcludedDate(event, original),
    );
}

/**
 * Check if a date is excluded from the series.
 *
 * @param event recurring event
 * @param start original start of the occurrence
 */
export function isExcludedDate(event: VEvent, start: Date): boolean {
    return Object.values(event.exdate ?? {}).some(date => new Date(date).getTime() === start.getTime());
}
