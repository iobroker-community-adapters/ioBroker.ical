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
