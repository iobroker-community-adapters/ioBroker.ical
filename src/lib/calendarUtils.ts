import type { CalendarConfig } from './adapter-config';
import { startOfDay } from './dateUtils';

/**
 * Calculate the end of the preview window.
 *
 * The window always ends at the end of the last preview day (23:59:59.999 local time),
 * not at the current time of that day. With 0 preview days the window ends tonight,
 * so events later today are still recognized (e.g. for the "later" states).
 *
 * @param now current date and time
 * @param daysPreview configured preview days
 * @returns end of the preview window
 */
export function getPreviewEnd(now: Date, daysPreview: number | string): Date {
    const end = new Date(now.getTime());
    end.setDate(end.getDate() + (parseInt(String(daysPreview), 10) || 0));
    end.setHours(23, 59, 59, 999);
    return end;
}

/**
 * Normalize a calendar URL.
 *
 * Calendar apps (e.g. Apple iCloud) share calendars as `webcal://` or `webcals://` links.
 * These are plain HTTPS downloads, so they are converted to `https://`.
 * Everything else is returned unchanged (also local file names).
 *
 * @param urlOrFile configured URL or file name
 * @returns URL usable for an HTTP(S) request or the unchanged file name
 */
export function normalizeCalendarUrl(urlOrFile: string): string {
    const value = (urlOrFile || '').trim();
    return value.replace(/^webcals?:\/\//i, 'https://');
}

/**
 * Check if the configured source is a remote URL (and not a file).
 *
 * @param urlOrFile configured URL or file name (already normalized)
 * @returns true for http:// and https:// URLs
 */
export function isRemoteUrl(urlOrFile: string): boolean {
    return /^https?:\/\//i.test(urlOrFile || '');
}

/**
 * Check if a text looks like a mistyped URL, e.g. "example.com/cal.ics", "https:/example.com" or "ttps//example.com".
 *
 * @param value configured URL or file name
 */
function isBrokenUrl(value: string): boolean {
    if (/^[a-z]:[\\/]/i.test(value)) {
        // Windows path like C:/calendar.ics
        return false;
    }
    // "//" at the start or after the first word, or a server name (with "." or ":") before the first slash
    return /^[^\\/]*\/\//.test(value) || /^[^\\/]*[^\\/.][.:][^\\/]*\//.test(value);
}

/**
 * Hide everything but the server of a calendar URL.
 *
 * Many calendars are shared with a secret link: Everyone who knows it can read the events.
 * So the whole URL must not be part of the log.
 *
 * @param urlOrFile configured URL or file name
 * @returns URL without credentials, path and query or the unchanged file name
 */
export function maskUrl(urlOrFile: string): string {
    const value = urlOrFile.trim();
    if (!/^[a-z][a-z\d+.-]*:\/\//i.test(value)) {
        // a mistyped URL is treated as file name, but it still contains the secret
        return isBrokenUrl(value) ? '*** (invalid URL)' : urlOrFile;
    }
    try {
        const { protocol, host } = new URL(urlOrFile);
        return `${protocol}//${host}/***`;
    } catch {
        return '*** (invalid URL)';
    }
}

/**
 * Get the text that identifies a calendar in the log.
 *
 * @param calendar configured calendar
 */
export function getCalendarLabel(calendar: Pick<CalendarConfig, 'name' | 'url'>): string {
    return `"${calendar.name}" (${maskUrl(calendar.url)})`;
}

/**
 * Make sure the first occurrence (DTSTART) of a recurring event is part of the dates.
 *
 * RFC 5545 says DTSTART always counts as the first occurrence, even if it does not
 * match the RRULE. The rrule library does not return it if UNTIL is a whole day before DTSTART
 * and, west of UTC, if an all-day series starts on the first day of the search window.
 *
 * @param dates occurrences returned by rrule.between()
 * @param start DTSTART of the event
 * @param from start of the search window
 * @param to end of the search window
 * @param dateOnly true for all-day events (compare by local date)
 * @returns dates including the start, sorted
 */
export function includeSeriesStart(dates: Date[], start: Date, from: Date, to: Date, dateOnly: boolean): Date[] {
    if (start < from || start > to) {
        return dates;
    }
    const key = (date: Date): number => (dateOnly ? startOfDay(date) : date).getTime();
    const startKey = key(start);
    if (dates.some(date => key(date) === startKey)) {
        return dates;
    }
    return [new Date(start.getTime()), ...dates].sort((a, b) => a.getTime() - b.getTime());
}
