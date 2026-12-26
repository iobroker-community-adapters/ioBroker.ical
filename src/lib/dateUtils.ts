/**
 * Move a date by some minutes.
 *
 * @param time date to move
 * @param offset offset in minutes
 */
export function addOffset(time: Date, offset: number): Date {
    return new Date(time.getTime() + offset * 60 * 1000);
}

/**
 * Interpret the local time as UTC, so that differences do not contain a change of the daylight-saving time.
 *
 * @param date date or timestamp
 * @returns timestamp in ms
 */
export function treatAsUTC(date: Date | number): number {
    const result = new Date(date);
    result.setMinutes(result.getMinutes() - result.getTimezoneOffset());
    return result.getTime();
}

/**
 * Check if the local time is midnight.
 *
 * @param date date to check
 */
export function isMidnight(date: Date): boolean {
    return date.getHours() === 0 && date.getMinutes() === 0 && date.getSeconds() === 0;
}

/**
 * Get the start (00:00) of a day relative to the given date.
 *
 * @param date any time of the day
 * @param days number of days to add
 */
export function startOfDay(date: Date, days = 0): Date {
    const result = new Date(date.getTime());
    result.setHours(0, 0, 0, 0);
    result.setDate(result.getDate() + days);
    return result;
}
