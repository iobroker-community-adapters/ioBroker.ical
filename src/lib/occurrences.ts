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
