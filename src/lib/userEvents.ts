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
 * Remove the namespace of the instance from an ID.
 *
 * @param id full ID, e.g. ical.0.events.1.Vacation
 * @param namespace namespace of the instance, e.g. ical.0
 */
export function removeNamespace(id: string, namespace: string): string {
    return id.startsWith(`${namespace}.`) ? id.substring(namespace.length + 1) : id;
}
