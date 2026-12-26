import type { VEvent } from 'node-ical';

/**
 * Get the text of a property. Outlook sends some properties with parameters, e.g. LOCATION;LANGUAGE=de-DE:Office
 *
 * @param value property of the event
 */
export function getText(value: VEvent['description']): string {
    return (typeof value === 'object' ? value?.val : value) || '';
}
