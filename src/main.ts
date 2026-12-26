import * as utils from '@iobroker/adapter-core';
import * as ical from 'node-ical';
import type { CalendarResponse, VEvent } from 'node-ical';

import type { CalendarConfig, UserEventConfig } from './lib/adapter-config';
import { buildFilter } from './lib/buildFilter';
import { getPreviewEnd } from './lib/calendarUtils';
import { cloneEvent } from './lib/cloneEvent';
import { addOffset, isMidnight, startOfDay, treatAsUTC } from './lib/dateUtils';
import { formatDate } from './lib/formatDate';
import { formatHtmlList, formatTextList } from './lib/formatLists';
import { insertSorted } from './lib/insertSorted';
import { isCalendarData } from './lib/isCalendarData';
import { loadCalendar } from './lib/loadCalendar';
import { stringifyTable } from './lib/serializeTable';
import type { TableEntry, UserEvent } from './lib/types';
import { getEventStateId } from './lib/userEvents';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** Delay before the adapter stops, so that the last states are written */
const STOP_DELAY_MS = 5000;
/** Number of calendar entries that are processed without a break for other tasks */
const ENTRIES_PER_BATCH = 100;

/** Event with a known end */
type CalendarEvent = VEvent & { end: Date };

/** Time window and settings to process one calendar */
interface ProcessingContext {
    calendarName: string;
    filter: RegExp | null;
    now: Date;
    previewStart: Date;
    previewEnd: Date;
}

class Ical extends utils.Adapter {
    private unloading = false;
    private stopTimer: ioBroker.Timeout | undefined;
    /** State operations which must be finished before the adapter terminates */
    private readonly pendingOperations = new Set<Promise<unknown>>();
    private tableEntries: TableEntry[] = [];
    private userEvents: UserEvent[] = [];

    public constructor(options: Partial<utils.AdapterOptions> = {}) {
        super({
            ...options,
            name: 'ical',
        });
        this.on('ready', this.onReady.bind(this));
        this.on('unload', this.onUnload.bind(this));
    }

    private async onReady(): Promise<void> {
        this.config.language = this.config.language || 'en';
        this.config.daysPast = parseInt(String(this.config.daysPast), 10) || 0;

        this.trackOperation(this.createHelpFile());
        // remove deprecated subscribe state (created in previous versions)
        this.trackOperation(this.delObjectAsync('trigger'));

        await this.syncUserEvents();
        if (!this.unloading) {
            await this.readAllCalendars();
        }
    }

    private onUnload(callback: () => void): void {
        this.unloading = true;
        this.clearTimeout(this.stopTimer);
        this.stopTimer = undefined;
        callback();
    }

    /**
     * Remember an operation, so that the adapter does not terminate before it is finished.
     *
     * @param operation running operation
     */
    private trackOperation(operation: Promise<unknown>): void {
        this.pendingOperations.add(operation);
        void operation
            .catch(err => this.log.debug(`State operation failed: ${String(err)}`))
            .finally(() => this.pendingOperations.delete(operation));
    }

    /** Terminate the adapter after all pending state operations are finished. */
    private scheduleStop(): void {
        this.clearTimeout(this.stopTimer);
        this.stopTimer = this.setTimeout(() => void this.stopAfterPendingOperations(), STOP_DELAY_MS);
    }

    private async stopAfterPendingOperations(): Promise<void> {
        this.stopTimer = undefined;
        await Promise.allSettled([...this.pendingOperations]);
        if (!this.unloading) {
            await this.stop?.();
        }
    }

    private async createHelpFile(): Promise<void> {
        const helpFilePath = '/UPLOAD_FILES_HERE.txt';
        if (!(await this.fileExistsAsync(this.namespace, helpFilePath))) {
            await this.writeFileAsync(this.namespace, helpFilePath, 'Place your *.ics files in this directory');
        }
    }

    /** Create the states of new user events and remove the states of events that were deleted in the configuration. */
    private async syncUserEvents(): Promise<void> {
        const days = parseInt(String(this.config.daysPreview), 10) + 1;

        for (const event of this.config.events) {
            event.enabled = toBoolean(event.enabled);
            event.display = toBoolean(event.display);
        }

        let states: ioBroker.StateObject[] = [];
        try {
            states = await this.getStatesOfAsync('', 'events');
        } catch (err) {
            this.log.debug(`Cannot read existing events: ${String(err)}`);
        }
        if (this.unloading) {
            return;
        }

        const existing = new Map(states.map(state => [this.removeNamespace(state._id), state]));
        const configured = this.config.events.flatMap(config =>
            getUserEventsOfDays(config, days).map(event => ({ config, id: getEventStateId(event) })),
        );

        for (const { config, id } of configured) {
            const state = existing.get(id);
            if (
                state?.common.name === config.name &&
                state.native?.enabled === config.enabled &&
                state.native?.display === config.display
            ) {
                continue;
            }
            try {
                const obj = await this.setObjectAsync(id, {
                    type: 'state',
                    common: {
                        name: config.name,
                        type: 'boolean',
                        role: 'indicator',
                    } as ioBroker.StateCommon,
                    native: {
                        enabled: config.enabled,
                        display: config.display,
                    },
                });
                this.log.info(`Event "${obj.id}" created`);
            } catch (err) {
                this.log.warn(`Event "${id}" could not be created: ${String(err)}`);
            }
        }

        const configuredIds = new Set(configured.map(({ id }) => id));
        for (const id of existing.keys()) {
            if (!configuredIds.has(id)) {
                await this.delObjectAsync(id);
                await this.delStateAsync(id);
            }
        }

        // the order is important: the first days are processed first
        this.userEvents = this.config.events
            .filter(config => config.enabled)
            .flatMap(config => getUserEventsOfDays(config, days))
            .sort((a, b) => a.day - b.day);
        await Promise.all(this.userEvents.map(event => this.initUserEvent(event)));
    }

    private removeNamespace(id: string): string {
        return id.replace(new RegExp(`${this.namespace}*.`, 'g'), '');
    }

    /**
     * Read the last state of a user event or create it.
     *
     * @param event user event
     */
    private async initUserEvent(event: UserEvent): Promise<void> {
        const id = getEventStateId(event);
        if (this.unloading) {
            return;
        }

        let state: ioBroker.State | null | undefined;
        try {
            state = await this.getStateAsync(id);
        } catch (err) {
            this.logStateError(`Cannot read state "${id}"`, err);
        }
        if (this.unloading) {
            return;
        }

        if (state) {
            event.state = state.val;
            return;
        }

        event.state = false;
        try {
            await this.setStateAsync(id, { val: false, ack: true });
            await this.writeTargetState(event, false);
        } catch (err) {
            this.logStateError(`Cannot write state "${id}"`, err);
        }
    }

    /**
     * Log an error of a state operation. While the adapter stops, such errors are expected.
     *
     * @param message what failed
     * @param err the error
     */
    private logStateError(message: string, err: unknown): void {
        if (this.unloading) {
            this.log.debug(`${message} while stopping: ${String(err)}`);
        } else {
            this.log.warn(`${message}: ${String(err)}`);
        }
    }

    /** Read all calendars at the same time and show the events. */
    private async readAllCalendars(): Promise<void> {
        this.tableEntries = [];
        for (const event of this.userEvents) {
            event.processed = false;
        }

        // only calendars with a URL are read, so only they can fail
        const calendars = (this.config.calendars || []).filter(calendar => calendar.url);
        const results = await Promise.all(calendars.map(calendar => this.readCalendar(calendar)));
        if (this.unloading) {
            return;
        }

        if (results.length && !results.includes(true)) {
            this.log.info('All calenders could not be processed, Do not clean up events');
            this.scheduleStop();
            return;
        }

        this.log.debug('displaying dates');
        this.showDates();
    }

    /**
     * Read and process one calendar.
     *
     * @param calendar configured calendar
     * @returns false if the calendar could not be read
     */
    private async readCalendar(calendar: CalendarConfig): Promise<boolean> {
        const { name, url } = calendar;
        this.log.debug(`reading calendar from URL: ${url}, color: ${calendar.color}`);

        let filter: RegExp | null = null;
        try {
            filter = buildFilter(calendar.filter, calendar.filterregex);
        } catch (e) {
            this.log.error(`invalid filter ${calendar.filter}: ${String(e)}`);
        }

        let content: string;
        try {
            content = await loadCalendar(this, calendar);
        } catch (err) {
            if (!this.unloading) {
                this.log.warn(`Error reading "${url}": ${err instanceof Error ? err.message : String(err)}`);
            }
            return false;
        }
        if (this.unloading) {
            return true;
        }
        if (!content) {
            // an empty file is a calendar without events, so the states of the events are reset
            this.log.warn(`Error reading "${url}": file is empty`);
            return true;
        }
        if (!isCalendarData(content)) {
            this.log.warn(`"${url}" is not a calendar file (BEGIN:VCALENDAR missing)`);
            return false;
        }
        this.log.debug(`File read successfully ${url}`);

        let data: CalendarResponse | undefined;
        try {
            data = await parseCalendar(content);
        } catch (err) {
            // a broken file must count as error, so the event states are not reset
            this.log.warn(`Cannot parse "${url}": ${String(err)}`);
            return false;
        }
        if (this.unloading || !data) {
            return true;
        }

        this.log.info(`processing URL: ${name} ${url}`);
        this.log.debug(JSON.stringify(data));

        const now = new Date();
        const context: ProcessingContext = {
            calendarName: name,
            filter,
            now,
            previewStart: startOfDay(now, -Number(this.config.daysPast)),
            // end of the last preview day, so events later on that day are included (#754)
            previewEnd: getPreviewEnd(now, this.config.daysPreview),
        };
        this.log.debug(
            `checkICal: startpreview - ${context.previewStart.toString()}, endpreview - ${context.previewEnd.toString()}`,
        );

        await this.processCalendar(data, context);
        return true;
    }

    /**
     * Process all events of a calendar.
     *
     * @param data parsed calendar, the entries are removed while processing to free the memory
     * @param context time window and settings
     */
    private async processCalendar(data: CalendarResponse, context: ProcessingContext): Promise<void> {
        let processedEntries = 0;
        for (const key of Object.keys(data)) {
            if (processedEntries++ % ENTRIES_PER_BATCH === 0) {
                await new Promise(resolve => setImmediate(resolve));
                if (this.unloading) {
                    return;
                }
            }

            const entry = data[key];
            delete data[key];

            // only events with summary and a start date are interesting
            if (
                entry &&
                'type' in entry &&
                entry.type === 'VEVENT' &&
                entry.summary !== undefined &&
                entry.start instanceof Date
            ) {
                this.log.debug(`ev[${key}]: ${JSON.stringify(entry)}`);
                await this.processEvent(entry, context);
            }
        }
    }

    /**
     * Process an event with all its occurrences in the time window.
     *
     * @param entry event of the calendar
     * @param context time window and settings
     */
    private async processEvent(entry: VEvent, context: ProcessingContext): Promise<void> {
        const event = withEnd(entry);
        if (event.rrule === undefined) {
            await this.processOccurrence(event, context, ' ');
            return;
        }

        const eventLength = getEventLength(event);
        const occurrences = this.getOccurrences(event, eventLength, context);
        for (const start of occurrences) {
            const occurrence = this.createOccurrence(event, start, eventLength);
            if (occurrence) {
                await this.processOccurrence(occurrence, context, ' rrule ');
            }
        }
    }

    /**
     * Get the start dates of a recurring event in the time window.
     *
     * @param event recurring event
     * @param eventLength length of the event in ms
     * @param context time window and settings
     */
    private getOccurrences(event: CalendarEvent, eventLength: number, context: ProcessingContext): Date[] {
        const { now, previewStart, previewEnd } = context;
        const today = startOfDay(now);
        // events that started earlier can still be running
        const from = new Date(Math.min(today.getTime(), today.getTime() - eventLength, previewStart.getTime()));

        let dates: Date[] = [];
        try {
            dates = event.rrule!.between(from, previewEnd, true);
        } catch (e) {
            this.log.error(
                `Issue detected in RRule, event ignored; Please forward debug information to iobroker.ical developer: ${e instanceof Error ? e.stack : String(e)}\n` +
                    `RRule: ${event.rrule!.toString()}\nnow3: ${from.toString()}\nendpreview: ${previewEnd.toString()}`,
            );
        }
        this.log.debug(
            `RRule event: start:${event.start.toString()}; from:${from.toString()}; endpreview:${previewEnd.toString()}; dates: ${JSON.stringify(dates)}`,
        );
        return dates;
    }

    /**
     * Create the event for one date of a recurring event.
     *
     * @param event recurring event
     * @param start start of this occurrence
     * @param eventLength length of the event in ms
     * @returns the event or null if this date is excluded
     */
    private createOccurrence(event: CalendarEvent, start: Date, eventLength: number): CalendarEvent | null {
        if (event.datetype === 'date') {
            // make sure to set the time to 00:00:00 so that
            // this event will be recognized as a date event
            start.setHours(0, 0, 0, 0);
        }

        let end = new Date(start.getTime() + eventLength);
        if (start.getTimezoneOffset() !== end.getTimezoneOffset()) {
            // DST difference, we need to correct it
            end = addOffset(end, end.getTimezoneOffset() - start.getTimezoneOffset());
        }

        // dates which are excluded from the series
        const excluded = Object.values(event.exdate ?? {}).some(date => new Date(date).getTime() === start.getTime());
        if (excluded) {
            this.log.debug(`   exclude ${start.toString()}`);
            return null;
        }

        // Copy the event before changing occurrence-specific top-level properties.
        // Keep parser-owned values such as RRule instances intact.
        let occurrence: CalendarEvent = Object.assign(cloneEvent(event), { start, end });

        // occurrences which were changed (moved, renamed, ...)
        for (const changed of Object.values(event.recurrences ?? {}) as VEvent[]) {
            if (changed.recurrenceid?.getTime() === occurrence.start.getTime()) {
                occurrence = withEnd(cloneEvent(changed));
                this.log.debug(`   different recurring found replaced with Event:${occurrence.start.toString()}`);
            }
        }
        return occurrence;
    }

    /**
     * Check one event and add it to the table if it is in the time window and not hidden.
     *
     * @param event single event or one occurrence of a recurring event
     * @param context time window and settings
     * @param rule type of the event in the table
     */
    private async processOccurrence(event: CalendarEvent, context: ProcessingContext, rule: string): Promise<void> {
        const { calendarName, now, previewStart, previewEnd } = context;

        // Outlook sends the summary with parameters
        const summary = (typeof event.summary === 'object' ? event.summary?.val : event.summary) || '';
        const location = event.location || '';

        // If not start point => ignore it
        if (!event.start) {
            return;
        }
        event.end = new Date(event.end.getTime());

        let fullDay = false;
        if (isMidnight(event.start) && isMidnight(event.end)) {
            // interpreted as one day; RFC says end date must be after start date
            if (event.end.getTime() === event.start.getTime() && event.datetype === 'date') {
                event.end.setDate(event.end.getDate() + 1);
            }
            fullDay = event.end.getTime() !== event.start.getTime();
        }

        if (this.config.forceFullday && !fullDay) {
            fullDay = true;
            event.start.setHours(0, 0, 0);
            event.end.setDate(event.end.getDate() + 1);
            event.end.setHours(0, 0, 0);
        }

        if (context.filter) {
            const content = `SUMMARY:${summary}\nDESCRIPTION:${event.description as string}\nLOCATION:${location as string}`;
            // a filter with the flag "g" remembers the last position
            context.filter.lastIndex = 0;
            if (context.filter.test(content)) {
                this.log.debug(`Event filtered using ${context.filter.toString()} by content: ${content}`);
                return;
            }
        }

        const { start, end } = event;
        const label = `Event (${fullDay ? 'full day' : 'time'}) ${JSON.stringify(rule)} ${summary} at ${start.toString()}`;

        let inTimeWindow = start < now && end > now;
        if (fullDay) {
            inTimeWindow ||= (start < previewEnd && start >= previewStart) || (end > previewStart && end <= previewEnd);
        } else {
            // Without configured past days an event that already ended is not shown.
            // With daysPast > 0 the past window applies to events with a time as well, so they stay
            // visible until previewStart, exactly like full day events do.
            const pastLimit = Number(this.config.daysPast) > 0 ? previewStart : now;
            inTimeWindow ||=
                (start >= previewStart && start < previewEnd && end >= pastLimit) ||
                (end >= pastLimit && end <= previewEnd);
        }
        if (!inTimeWindow) {
            this.log.debug(`${label} filtered out, because it does not belong to the time interval`);
            return;
        }

        if (!(await this.checkUserEvents(summary, event, now))) {
            this.log.debug(`${label} not displayed, because it belongs to hidden user events`);
            return;
        }

        const date = formatDate(this, start, end, fullDay);
        // The order of the fields is the order in data.table
        insertSorted(this.tableEntries, {
            date: date.text,
            event: summary,
            _class: `ical_${calendarName} ${date._class}`,
            _date: new Date(start.getTime()),
            // additional fields for iobroker.occ
            _end: new Date(end.getTime()),
            _section: event.description,
            _IDID: event.uid,
            _allDay: fullDay,
            _private: event.class === 'PRIVATE',
            _rule: rule,
            location,
            _calName: calendarName,
            _calColor: this.config.calendars.find(calendar => calendar.name === calendarName)?.color,
            _object: event,
        });
        this.log.debug(`${label} added as ${date.text}`);
    }

    /**
     * Set the states of all user events that match the calendar event.
     *
     * @param summary title of the calendar event
     * @param event calendar event
     * @param now current time
     * @returns false if the calendar event should not be displayed
     */
    private async checkUserEvents(summary: string, event: CalendarEvent, now: Date): Promise<boolean> {
        // show unknown events
        let display = true;

        for (const userEvent of this.userEvents) {
            if (!this.isNameMatching(summary, userEvent.name)) {
                continue;
            }
            display = userEvent.display;
            if (!isActive(userEvent, event, now) || userEvent.processed) {
                continue;
            }

            userEvent.processed = true;
            if (!userEvent.state) {
                userEvent.state = true;
                const id = getEventStateId(userEvent);
                this.log.info(`Set ${id} to true`);
                await this.setStateAsync(id, { val: true, ack: true });
                await this.writeTargetState(userEvent, true);
            }
        }
        return display;
    }

    private isNameMatching(summary: string, name: string): boolean {
        if (this.config.ignoreCaseInEventname) {
            summary = summary.toLowerCase();
            name = name.toLowerCase();
        }
        return this.config.exactMatchInEventname ? summary === name : summary.includes(name);
    }

    /**
     * Write the state that is controlled by a user event.
     *
     * @param event user event
     * @param active true if the event is active now
     */
    private async writeTargetState(event: UserEvent, active: boolean): Promise<void> {
        if (!event.target) {
            return;
        }
        const { id, on, off, ack } = event.target;
        try {
            const obj = await this.getForeignObjectAsync(id);
            if (!obj) {
                this.log.warn(`Cannot set "${id}": object does not exist`);
                return;
            }
            const value = convertValue(active ? on : off, (obj.common as ioBroker.StateCommon | undefined)?.type);
            this.log.info(`Set ${id} to ${value} with ack=${ack}`);
            await this.setForeignStateAsync(id, value, ack);
        } catch (err) {
            this.log.warn(`Cannot set "${id}": ${String(err)}`);
        }
    }

    /** Show dates and terminate the adapter afterwards, even if writing of states failed. */
    private showDates(): void {
        this.trackOperation(
            this.displayDates()
                .catch(err => this.logStateError('Cannot update states', err))
                .then(() => !this.unloading && this.scheduleStop()),
        );
    }

    private async displayDates(): Promise<void> {
        const now = new Date();
        const counters = { yesterday: 0, today: 0, tomorrow: 0 };
        const isOnDay = (entry: TableEntry, day: number): boolean =>
            entry._end > startOfDay(now, day) && entry._date < startOfDay(now, day + 1);
        for (const entry of this.tableEntries) {
            counters.yesterday += Number(isOnDay(entry, -1));
            counters.today += Number(isOnDay(entry, 0));
            counters.tomorrow += Number(isOnDay(entry, 1));
        }

        const table = stringifyTable(this.tableEntries);
        this.log.debug(`Dates array (data.table): ${table}`);

        await this.setStateAsync('data.table', { val: table, ack: true });
        await this.setStateAsync('data.html', { val: formatHtmlList(this, this.tableEntries), ack: true });
        await this.setStateAsync('data.text', { val: formatTextList(this, this.tableEntries), ack: true });
        await this.setStateAsync('data.count', { val: counters.today, ack: true });
        await this.setStateAsync('data.countTomorrow', { val: counters.tomorrow, ack: true });
        await this.setStateAsync('data.countYesterday', { val: counters.yesterday, ack: true });

        // set not processed events to false
        for (const event of this.userEvents) {
            if (!event.processed && event.state) {
                event.state = false;
                const id = getEventStateId(event);
                this.log.info(`Set ${id} to false`);
                await this.setStateAsync(id, { val: false, ack: true });
                await this.writeTargetState(event, false);
            }
        }
    }
}

/**
 * Convert a checkbox that was stored as text by an old version.
 *
 * @param value value of the configuration
 */
function toBoolean(value: UserEventConfig['enabled']): boolean {
    return typeof value === 'string' ? value === 'true' : value;
}

/**
 * Get the user events for all preview days. Today has separate events for "today", "now" and "later".
 *
 * @param config configured event
 * @param days number of days including today
 */
function getUserEventsOfDays(config: UserEventConfig, days: number): UserEvent[] {
    const result: UserEvent[] = [];
    for (let day = 0; day < days; day++) {
        for (const type of day ? [null] : (['today', 'now', 'later'] as const)) {
            const event: UserEvent = {
                name: config.name,
                processed: false,
                state: null,
                display: !!config.display,
                day,
                type,
            };
            if (type === 'now' && config.id) {
                // ack is missing in the configuration of very old versions
                event.target = {
                    id: config.id,
                    on: config.on,
                    off: config.off,
                    ack: typeof config.ack === 'boolean' ? config.ack : true,
                };
            }
            result.push(event);
        }
    }
    return result;
}

/**
 * Check if a calendar event activates a user event.
 *
 * @param userEvent user event of one day
 * @param event calendar event
 * @param now current time
 */
function isActive(userEvent: UserEvent, event: CalendarEvent, now: Date): boolean {
    switch (userEvent.type) {
        case 'now':
            return event.start <= now && now <= event.end;
        case 'later':
            return event.start > now && event.start < startOfDay(now, 1);
        default:
            return event.end > startOfDay(now, userEvent.day) && event.start < startOfDay(now, userEvent.day + 1);
    }
}

/**
 * Convert the configured text into a value for the type of the state.
 *
 * @param value configured text
 * @param type type of the state
 */
function convertValue(
    value: string | number | boolean | null | undefined,
    type: ioBroker.CommonType | undefined,
): ioBroker.StateValue {
    if (value === 'null' || value === null || value === undefined) {
        return null;
    }
    switch (type) {
        case 'boolean':
            return value === true || value === 'true' || value === 1 || value === '1';
        case 'number':
            return parseFloat(String(value));
        case 'string':
            return value.toString();
        default:
            return value;
    }
}

/**
 * Make sure that the event has an end. Without an end it is a full day event or it ends when it starts.
 *
 * @param event event of the calendar
 */
function withEnd(event: VEvent): CalendarEvent {
    if (!(event.end instanceof Date)) {
        event.end = new Date(event.start.getTime());
        if (isMidnight(event.start)) {
            event.end.setDate(event.end.getDate() + 1);
        }
    }
    return event as CalendarEvent;
}

/**
 * Get the length of an event in ms.
 *
 * @param event event of the calendar
 */
function getEventLength(event: CalendarEvent): number {
    if (event.datetype !== 'date') {
        return treatAsUTC(event.end) - treatAsUTC(event.start);
    }

    // whole day event: use full days
    const lastDay = new Date(event.end.getTime());
    if (isMidnight(lastDay)) {
        // the end of a full day event is exclusive
        lastDay.setDate(lastDay.getDate() - 1);
    }
    lastDay.setHours(23, 59, 59, 0);
    const length = treatAsUTC(lastDay) - treatAsUTC(startOfDay(event.start));
    return Math.ceil(length / MS_PER_DAY) * MS_PER_DAY;
}

function parseCalendar(content: string): Promise<CalendarResponse | undefined> {
    return new Promise((resolve, reject) =>
        ical.parseICS(content, (err, data) =>
            err ? reject(err instanceof Error ? err : new Error(String(err))) : resolve(data),
        ),
    );
}

if (require.main !== module) {
    // Export the constructor in compact mode
    module.exports = (options: Partial<utils.AdapterOptions> | undefined) => new Ical(options);
} else {
    // otherwise start the instance directly
    (() => new Ical())();
}
