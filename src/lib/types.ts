import type { VEvent } from 'node-ical';

/** The parts of the adapter that the helper functions need */
export type AdapterContext = Pick<ioBroker.Adapter, 'config' | 'log'>;

/** Event with a known end */
export type CalendarEvent = VEvent & { end: Date };

/** Single event or one date of a recurring event. It is evaluated many times, so it must not be changed. */
export interface Occurrence {
    /** Name of the calendar */
    calendarName: string;
    /** Calendar event with the start and end of this occurrence */
    event: CalendarEvent;
    /** Title of the event */
    summary: string;
    /** True for a full day event */
    fullDay: boolean;
    /** " rrule " for a recurring event, otherwise " " */
    rule: string;
}

/** Entry of data.table. Scripts and other adapters (e.g. iobroker.occ) read these fields, do not rename them. */
export interface TableEntry {
    /** Formatted date and time */
    date: string;
    /** Title of the event */
    event: string;
    /** CSS classes for the calendar and the day */
    _class: string;
    /** Start of the event */
    _date: Date;
    /** End of the event */
    _end: Date;
    /** Description of the event */
    _section: VEvent['description'];
    /** UID of the event */
    _IDID: string;
    /** True for a full day event */
    _allDay: boolean;
    /** True if the class of the event is PRIVATE */
    _private: boolean;
    /** " rrule " for a recurring event, otherwise " " */
    _rule: string;
    /** Location of the event, can be empty */
    location: NonNullable<VEvent['location']>;
    /** Name of the calendar */
    _calName: string;
    /** Color of the calendar */
    _calColor: string | undefined;
    /** Event as parsed by node-ical */
    _object: VEvent;
}

/** Foreign state that is written together with a user event */
export interface TargetState {
    /** ID of the state */
    id: string;
    /** Value if the event starts */
    on: string;
    /** Value if the event is over */
    off: string;
    /** Acknowledge flag for the value */
    ack: boolean;
}

/** User event for one day, controlled by the calendars */
export interface UserEvent {
    /** Configured name, it is searched in the titles of the calendar events */
    name: string;
    /** True if a calendar event was found in this calculation */
    processed: boolean;
    /** Last value of the state */
    state: ioBroker.StateValue;
    /** False if the calendar events should not be shown in the table */
    display: boolean;
    /** 0 is today, 1 is tomorrow and so on */
    day: number;
    /** Only used for today */
    type: 'today' | 'now' | 'later' | null;
    /** Only used for the type "now" */
    target?: TargetState;
}
