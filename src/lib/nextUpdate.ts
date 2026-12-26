const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
// The timer is checked at least once an hour, so a changed system clock has no lasting effect
const MAX_DELAY = HOUR;
// Events without duration (start = end) are used as trigger, so they are active for a short time
const TRIGGER_DURATION = MINUTE;

/**
 * Get the time until which an event is active.
 *
 * @param event event with its start and end
 * @param event.start start of the event
 * @param event.end end of the event
 * @returns the end of the event or a later time if the event has no duration
 */
export function getActiveEnd({ start, end }: { start: Date; end: Date }): Date {
    return end > start ? end : new Date(start.getTime() + TRIGGER_DURATION);
}

/**
 * Get the time until the text with the remaining time ("still 3 hours left") changes.
 *
 * The text shows rounded days, below one day rounded hours and below one hour rounded minutes.
 *
 * @param left remaining time of the event in ms
 * @returns time until the next change in ms
 */
export function getCountdownDelay(left: number): number {
    const unit = [DAY, HOUR, MINUTE].find(ms => Math.round(left / ms) >= 1) || MINUTE;
    return left - (Math.round(left / unit) - 0.5) * unit + 1;
}

/**
 * Get the delay until the states must be calculated again.
 *
 * The states change when an event starts or ends and at midnight. Events are active until the
 * last millisecond of their end, so they are checked one millisecond later.
 *
 * @param occurrences expanded events
 * @param now current time
 * @param countdown true if the remaining time of running events is shown
 * @returns delay in ms
 */
export function getUpdateDelay(
    occurrences: { event: { start: Date; end: Date } }[],
    now: Date,
    countdown: boolean,
): number {
    const time = now.getTime();
    // calculated with the local date, as a day can have 23 or 25 hours
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
    let delay = Math.min(midnight - time, MAX_DELAY);

    for (const { event } of occurrences) {
        const start = event.start.getTime();
        const end = getActiveEnd(event).getTime();
        if (start >= time) {
            delay = Math.min(delay, start + 1 - time);
        }
        if (end >= time) {
            delay = Math.min(delay, end + 1 - time);
            if (countdown && start < time) {
                // The remaining time is shown in local time
                const offset = (now.getTimezoneOffset() - event.end.getTimezoneOffset()) * MINUTE;
                delay = Math.min(delay, getCountdownDelay(end - time + offset));
            }
        }
    }

    return Math.max(delay, 1);
}
