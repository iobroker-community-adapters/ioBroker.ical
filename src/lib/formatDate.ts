import { isMidnight, startOfDay, treatAsUTC } from './dateUtils';
import { type TextKey, translate } from './dictionary';
import { formatTimeLeft } from './timeLeft';
import type { AdapterContext } from './types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const ARROW = '&#8594; ';

/** Texts of the next days, the index is the number of days from today */
const DAY_KEYS = [
    'today',
    'tomorrow',
    'dayafter',
    '3days',
    '4days',
    '5days',
    '6days',
    'oneweek',
] as const satisfies TextKey[];

/** Texts for running events that end in exactly this number of days */
const WEEKS_LEFT_KEYS: Record<number, TextKey> = {
    7: '1week_left',
    14: '2week_left',
    21: '3week_left',
    28: '4week_left',
    35: '5week_left',
    42: '6week_left',
};

/** Formatted date of an event */
export interface FormattedDate {
    /** Date and time for the output */
    text: string;
    /** CSS class like "ical_today", empty if the event is more than one week away */
    _class: string;
}

function pad(value: number, enabled = true): string {
    return enabled ? value.toString().padStart(2, '0') : value.toString();
}

/**
 * Format the time range of an event that is shown behind the date, e.g. " 10:00-11:00".
 *
 * @param adapter adapter instance
 * @param start start of the event
 * @param end end of the event
 * @param alreadyStarted true if the event is running
 */
function formatTimeRange(adapter: AdapterContext, start: Date, end: Date, alreadyStarted: boolean): string {
    const { config, log } = adapter;
    let time = alreadyStarted
        ? ''
        : ` ${pad(start.getHours(), config.dataPaddingWithZeros)}:${pad(start.getMinutes())}`;

    const duration = treatAsUTC(end) - treatAsUTC(start);
    if (duration <= 0) {
        return time;
    }

    time += alreadyStarted ? ' ' : '-';
    time += `${pad(end.getHours(), config.dataPaddingWithZeros)}:${pad(end.getMinutes())}`;

    const startDayEnd = new Date();
    startDayEnd.setFullYear(start.getFullYear());
    startDayEnd.setMonth(start.getMonth());
    startDayEnd.setDate(start.getDate() + 1);
    startDayEnd.setHours(0, 0, 0, 0);

    // end is next day
    if (end > startDayEnd) {
        const firstDay = new Date();
        if (!alreadyStarted) {
            firstDay.setDate(start.getDate());
            firstDay.setMonth(start.getMonth());
            firstDay.setFullYear(start.getFullYear());
        }
        firstDay.setHours(0, 0, 1, 0);
        const timeDiff = treatAsUTC(end) - treatAsUTC(firstDay);
        log.debug(
            `    time difference: ${timeDiff} (${start.toString()}-${end.toString()} / ${firstDay.toString()}) --> ${timeDiff / MS_PER_DAY}`,
        );
        if (duration >= MS_PER_DAY) {
            time += `+${Math.floor(timeDiff / MS_PER_DAY)}`;
        }
    } else if (config.replaceDates && end.getHours() === 0 && end.getMinutes() === 0) {
        time = ' ';
    }
    return time;
}

/**
 * Format the text of a running event: the remaining time or the end of the event.
 *
 * @param adapter adapter instance
 * @param start start of the event
 * @param end end of the event
 * @param fullDay true for a full day event
 */
function formatRunningEvent(adapter: AdapterContext, start: Date, end: Date, fullDay: boolean): string {
    const { config, log } = adapter;
    if (config.replaceDates) {
        const timeLeft = treatAsUTC(end) - treatAsUTC(Date.now());
        let daysLeft = Math.round(timeLeft / MS_PER_DAY);
        const hoursLeft = Math.round(timeLeft / (1000 * 60 * 60));
        const minutesLeft = Math.round(timeLeft / (1000 * 60));
        log.debug(
            `    time difference: ${daysLeft}/${hoursLeft}/${minutesLeft} (${start.toString()}-${end.toString()})`,
        );
        if (config.forceFullday && daysLeft < 1) {
            daysLeft = 1;
        }

        if (WEEKS_LEFT_KEYS[daysLeft]) {
            return translate(WEEKS_LEFT_KEYS[daysLeft], config.language);
        }
        if (daysLeft >= 1) {
            return formatTimeLeft(daysLeft, 'day', config.language);
        }
        if (hoursLeft >= 1) {
            return formatTimeLeft(hoursLeft, 'hour', config.language);
        }
        return formatTimeLeft(minutesLeft, 'minute', config.language);
    }

    const lastDay = new Date(end.getTime());
    if (fullDay && isMidnight(end)) {
        // the end of a full day event is exclusive, so show the day before
        lastDay.setSeconds(lastDay.getSeconds() - 1);
        log.debug(`Adjust enddate to exclude 0:0:0 end: ${lastDay.toString()}`);
    }

    const time =
        config.fulltime && fullDay
            ? config.fulltime
            : `${pad(end.getHours(), config.dataPaddingWithZeros)}:${pad(end.getMinutes())}`;
    return `${ARROW}${formatDay(lastDay, config)} ${time}`;
}

function formatDay(date: Date, config: ioBroker.AdapterConfig): string {
    const day = pad(date.getDate(), config.dataPaddingWithZeros);
    const month = pad(date.getMonth() + 1, config.dataPaddingWithZeros);
    return `${day}.${month}.${config.hideYear ? '' : date.getFullYear()}`;
}

/**
 * Format the date and time of an event as configured.
 *
 * @param adapter adapter instance
 * @param start start of the event
 * @param end end of the event
 * @param fullDay true for a full day event
 */
export function formatDate(adapter: AdapterContext, start: Date, end: Date, fullDay: boolean): FormattedDate {
    const { config, log } = adapter;
    const now = new Date();
    const alreadyStarted = start < now && end > now;
    const startDay = startOfDay(start).getTime();

    const todayOnly =
        fullDay && startDay === startOfDay(now).getTime() && startOfDay(end).getTime() === startOfDay(now, 1).getTime();
    log.debug(
        `    todayOnly = ${todayOnly}: (${start.toString()}-${end.toString()}), alreadyStarted=${alreadyStarted}`,
    );

    if (alreadyStarted && !todayOnly && (config.arrowAlreadyStarted || config.replaceDates)) {
        return { text: formatRunningEvent(adapter, start, end, fullDay), _class: 'ical_today' };
    }

    const time =
        config.fulltime && fullDay ? ` ${config.fulltime}` : formatTimeRange(adapter, start, end, alreadyStarted);

    let key = DAY_KEYS.find((_key, days) => startDay === startOfDay(now, days).getTime());
    if (!key && alreadyStarted) {
        key = 'today';
    }

    return {
        text:
            config.replaceDates && key
                ? `${translate(key, config.language)}${time}`
                : `${formatDay(start, config)}${time}`,
        _class: key ? `ical_${key}` : '',
    };
}
