import type { UserEvent } from './types';

/**
 * Remove characters from the name of an event that are not allowed in state IDs.
 *
 * @param name configured name
 */
export function shrinkStateName(name: string): string {
    return name.replace(/[\s."`'*,\\?<>[\];:]+/g, '') || 'onlySpecialCharacters';
}

/**
 * Get the state ID of a user event without namespace.
 *
 * @param event day, type and name of the event
 */
export function getEventStateId(event: Pick<UserEvent, 'day' | 'type' | 'name'>): string {
    return `events.${event.day}.${event.type ? `${event.type}.` : ''}${shrinkStateName(event.name)}`;
}

/**
 * Get the channel for the user events of one of the next days.
 *
 * @param day 1 is tomorrow. The channels of today (0) are created by js-controller, see `instanceObjects`
 */
export function getDayChannel(day: number): ioBroker.SettableChannelObject {
    const name: ioBroker.StringOrTranslated =
        day === 1
            ? {
                  en: 'Events of tomorrow (controlled by calendar)',
                  de: 'Ereignisse von morgen (durch Kalender kontrolliert)',
                  ru: 'События завтра (контролируется календарем)',
                  pt: 'Eventos de amanhã (controlado pelo calendário)',
                  nl: 'Gebeurtenissen van morgen (bestuurd door kalender)',
                  fr: 'Événements de demain (contrôlés par calendrier)',
                  it: 'Eventi di domani (controllati dal calendario)',
                  es: 'Eventos de mañana (controlados por calendario)',
                  pl: 'Wydarzenia jutro (kontrolowane przez kalendarz)',
                  uk: 'Події завтра (контрольовані календарем)',
                  'zh-cn': '明天的活动（由日历控制）',
              }
            : {
                  en: `Events in ${day} days (controlled by calendar)`,
                  de: `Ereignisse in ${day} Tagen (durch Kalender kontrolliert)`,
                  ru: `События через ${day} дн. (контролируется календарем)`,
                  pt: `Eventos em ${day} dias (controlado pelo calendário)`,
                  nl: `Gebeurtenissen over ${day} dagen (bestuurd door kalender)`,
                  fr: `Événements dans ${day} jours (contrôlés par calendrier)`,
                  it: `Eventi tra ${day} giorni (controllati dal calendario)`,
                  es: `Eventos en ${day} días (controlados por calendario)`,
                  pl: `Wydarzenia za ${day} dni (kontrolowane przez kalendarz)`,
                  uk: `Події через ${day} дн. (контрольовані календарем)`,
                  'zh-cn': `${day}天后的活动（由日历控制）`,
              };
    return { type: 'channel', common: { name }, native: {} };
}

/**
 * Remove the namespace of the instance from an ID.
 *
 * @param id full ID, e.g. ical.0.events.1.Vacation
 * @param namespace namespace of the instance, e.g. ical.0
 */
export function removeNamespace(id: string, namespace: string): string {
    return id.startsWith(`${namespace}.`) ? id.substring(namespace.length + 1) : id;
}
