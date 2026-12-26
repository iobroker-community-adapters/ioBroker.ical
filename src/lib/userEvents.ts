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
