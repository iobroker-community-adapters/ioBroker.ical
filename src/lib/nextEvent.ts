import { startOfDay } from './dateUtils';
import { shrinkStateName } from './userEvents';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** All states with the next date of the user events are below this channel */
export const NEXT_EVENTS_PREFIX = 'events.next.';

/**
 * Get the ID of the channel with the next date of a user event without namespace.
 *
 * @param name configured name
 */
export function getNextEventChannel(name: string): string {
    return `${NEXT_EVENTS_PREFIX}${shrinkStateName(name)}`;
}

/**
 * Get the number of days until a date, 0 is today and 1 is tomorrow.
 *
 * @param date date of the event
 * @param now current time
 */
export function getDaysUntil(date: Date | number, now: Date): number {
    // rounded, as a day can have 23 or 25 hours
    return Math.round((startOfDay(new Date(date)).getTime() - startOfDay(now).getTime()) / MS_PER_DAY);
}

/**
 * Get the objects for the next date of a user event.
 *
 * @param name configured name
 * @returns objects with their ID without namespace
 */
export function getNextEventObjects(name: string): Record<string, ioBroker.SettableObject> {
    const channel = getNextEventChannel(name);
    return {
        [channel]: { type: 'channel', common: { name }, native: {} },
        [`${channel}.start`]: {
            type: 'state',
            common: {
                name: {
                    en: 'Start of the next event',
                    de: 'Beginn des nächsten Termins',
                    ru: 'Начало следующего события',
                    pt: 'Início do próximo evento',
                    nl: 'Begin van de volgende gebeurtenis',
                    fr: 'Début du prochain événement',
                    it: 'Inizio del prossimo evento',
                    es: 'Inicio del próximo evento',
                    pl: 'Początek następnego wydarzenia',
                    uk: 'Початок наступної події',
                    'zh-cn': '下一个活动的开始时间',
                },
                type: 'number',
                role: 'date.start',
                read: true,
                write: false,
            },
            native: {},
        },
        [`${channel}.days`]: {
            type: 'state',
            common: {
                name: {
                    en: 'Days until the next event (0 = today)',
                    de: 'Tage bis zum nächsten Termin (0 = heute)',
                    ru: 'Дней до следующего события (0 = сегодня)',
                    pt: 'Dias até o próximo evento (0 = hoje)',
                    nl: 'Dagen tot de volgende gebeurtenis (0 = vandaag)',
                    fr: "Jours jusqu'au prochain événement (0 = aujourd'hui)",
                    it: 'Giorni al prossimo evento (0 = oggi)',
                    es: 'Días hasta el próximo evento (0 = hoy)',
                    pl: 'Dni do następnego wydarzenia (0 = dzisiaj)',
                    uk: 'Днів до наступної події (0 = сьогодні)',
                    'zh-cn': '距下一个活动的天数（0 = 今天）',
                },
                type: 'number',
                role: 'value',
                read: true,
                write: false,
            },
            native: {},
        },
    };
}
