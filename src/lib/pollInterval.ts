/** Default poll interval in minutes */
export const DEFAULT_INTERVAL = 30;
const MIN_INTERVAL = 5;
const MAX_INTERVAL = 24 * 60;
const RETRY_INTERVAL = 30;

/**
 * Get a valid poll interval from the configured value.
 *
 * @param value configured interval in minutes
 * @returns interval in minutes
 */
export function normalizeInterval(value: unknown): number {
    const minutes = parseInt(String(value), 10);
    if (!(minutes > 0)) {
        return DEFAULT_INTERVAL;
    }
    return Math.min(Math.max(minutes, MIN_INTERVAL), MAX_INTERVAL);
}

/**
 * Count the values which are matched by one field of a cron expression.
 *
 * @param field cron field, like "0,30", "10-50/20" or "6-22"
 * @param max highest value of the field (59 for minutes, 23 for hours)
 * @returns number of matched values, 0 if the field is invalid
 */
function countCronValues(field: string, max: number): number {
    const values = new Set<number>();
    for (const part of field.split(',')) {
        const match = part.match(/^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/);
        if (!match) {
            return 0;
        }
        const step = match[3] === undefined ? 1 : parseInt(match[3], 10);
        const from = match[1] === undefined ? 0 : parseInt(match[1], 10);
        let to = from;
        if (match[2] !== undefined) {
            to = parseInt(match[2], 10);
        } else if (match[1] === undefined || match[3] !== undefined) {
            to = max;
        }
        if (!step || from > to || to > max) {
            return 0;
        }
        for (let value = from; value <= to; value += step) {
            values.add(value);
        }
    }
    return values.size;
}

/**
 * Convert the cron schedule of adapter versions up to 1.23 into a poll interval,
 * which leads to the same number of downloads per day.
 *
 * @param schedule cron expression with 5 or 6 (with seconds) fields
 * @returns interval in minutes, the default interval if the schedule cannot be converted
 */
export function scheduleToInterval(schedule: unknown): number {
    const fields = typeof schedule === 'string' ? schedule.trim().split(/\s+/) : [];
    if (fields.length === 6) {
        fields.shift();
    }
    if (fields.length !== 5) {
        return DEFAULT_INTERVAL;
    }
    const runsPerDay = countCronValues(fields[0], 59) * countCronValues(fields[1], 23);
    return runsPerDay ? normalizeInterval(Math.round((24 * 60) / runsPerDay)) : DEFAULT_INTERVAL;
}

/**
 * Get the delay until the next download.
 *
 * The delay starts with the end of the previous download and is extended by a random part of up to 10 %.
 * So the installations do not request the calendar servers at the same time.
 *
 * @param interval poll interval in minutes
 * @param failed true if a calendar could not be downloaded, then a long interval is shortened
 * @param random random number generator (0 <= x < 1)
 * @returns delay in ms
 */
export function getPollDelay(interval: number, failed: boolean, random = Math.random): number {
    const minutes = failed ? Math.min(interval, RETRY_INTERVAL) : interval;
    return Math.round(minutes * 60_000 * (1 + random() * 0.1));
}
