import type { CalendarConfig } from './adapter-config';

/**
 * Create the regular expression for the configured filter of a calendar.
 *
 * @param filter list of words separated by ";" or a regular expression like "/abc/i"
 * @param filterregex true if the filter is a regular expression
 * @returns the filter or null if nothing is configured
 * @throws {Error} if the regular expression is invalid
 */
export function buildFilter(
    filter: string | undefined,
    filterregex: CalendarConfig['filterregex'] | undefined,
): RegExp | null {
    let expression: string;
    if (filterregex === 'true' || filterregex === true) {
        expression = filter || '';
    } else {
        const words = (filter || '')
            .split(';')
            .map(word => word.trim())
            .filter(word => word);
        expression = words.length ? `/${words.map(word => `(${word})`).join('|')}/g` : '';
    }
    if (!expression) {
        return null;
    }

    const [, source, flags] = expression.split('/');
    return new RegExp(source, flags);
}
