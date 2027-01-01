import * as utils from '@iobroker/adapter-core';
import * as ical from 'node-ical';
import type { CalendarResponse, VEvent } from 'node-ical';

import type { CalendarConfig, UserEventConfig } from './lib/adapter-config';
import { buildFilter } from './lib/buildFilter';
import { getCalendarLabel, getPreviewEnd, includeSeriesStart } from './lib/calendarUtils';
import { cloneEvent } from './lib/cloneEvent';
import { addOffset, isMidnight, startOfDay, treatAsUTC } from './lib/dateUtils';
import { formatDate } from './lib/formatDate';
import { formatHtmlList, formatTextList } from './lib/formatLists';
import { getText } from './lib/getText';
import { insertSorted } from './lib/insertSorted';
import { isCalendarData } from './lib/isCalendarData';
import { loadCalendar } from './lib/loadCalendar';
import { NEXT_EVENTS_PREFIX, getDaysUntil, getNextEventChannel, getNextEventObjects } from './lib/nextEvent';
import { getActiveEnd, getUpdateDelay } from './lib/nextUpdate';
import { findChangedOccurrence, getChangedOccurrencesOutside, isExcludedDate } from './lib/occurrences';
import { DEFAULT_INTERVAL, getPollDelay, normalizeInterval, scheduleToInterval } from './lib/pollInterval';
import { stringifyTable } from './lib/serializeTable';
import type { CalendarEvent, Occurrence, TableEntry, UserEvent } from './lib/types';
import { getDayChannel, getEventStateId, removeNamespace } from './lib/userEvents';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** Events are expanded for this number of days more than displayed, so they are known until the next download */
const EXTRA_PREVIEW_DAYS = 2;
/** Number of calendar entries that are processed without a break for other tasks */
const ENTRIES_PER_BATCH = 100;

/** Time window and settings to expand the events of one calendar */
interface ProcessingContext {
    calendarName: string;
    filter: RegExp | null;
    now: Date;
    previewStart: Date;
    previewEnd: Date;
}

class Ical extends utils.Adapter {
    private unloading = false;
    /** Cancels running downloads if the adapter stops */
    private readonly stopController = new AbortController();
    /** Timer for the next download of the calendars */
    private pollTimer: ioBroker.Timeout | undefined;
    /** Timer for the next start or end of an event */
    private updateTimer: ioBroker.Timeout | undefined;
    /** True while the calendars are downloaded */
    private reading = false;
    /** True if the calendars must be read again after the running download */
    private readAgain = false;
    /** Calculations of the states run one after another */
    private updateQueue: Promise<void> = Promise.resolve();
    /** Expanded events of every calendar (same index as in the configuration), undefined if it was never read */
    private occurrences: (Occurrence[] | undefined)[] = [];
    private tableEntries: TableEntry[] = [];
    private userEvents: UserEvent[] = [];
    /** Names of the enabled user events for every channel in `events.next` */
    private readonly nextEvents = new Map<string, string[]>();

    public constructor(options: Partial<utils.AdapterOptions> = {}) {
        super({
            ...options,
            name: 'ical',
        });
        this.on('ready', () => {
            this.onReady().catch(err => !this.unloading && this.log.error(`Cannot start: ${String(err)}`));
        });
        this.on('stateChange', this.onStateChange.bind(this));
        this.on('unload', this.onUnload.bind(this));
    }

    private async onReady(): Promise<void> {
        this.config.language = this.config.language || 'en';
        this.config.daysPast = parseInt(String(this.config.daysPast), 10) || 0;
        this.config.pollInterval = normalizeInterval(this.config.pollInterval);

        await this.setStateAsync('info.connection', false, true);

        if (await this.migrateSchedule()) {
            // js-controller restarts the instance now. Continue only if it does not
            await this.delay(15000);
        }
        if (this.unloading) {
            return;
        }

        try {
            await this.createHelpFile();
            // remove deprecated subscribe state (created in previous versions)
            await this.delObjectAsync('trigger');
        } catch (err) {
            this.log.debug(`Cannot prepare instance: ${String(err)}`);
        }

        await this.subscribeStatesAsync('control.refresh');
        await this.syncUserEvents();
        await this.readCalendars();
    }

    private onStateChange(id: string, state: ioBroker.State | null | undefined): void {
        if (id === `${this.namespace}.control.refresh` && state?.val && !state.ack) {
            this.log.debug('Read calendars because of control.refresh');
            this.setStateAsync(id, true, true).catch(err => this.logStateError('Cannot confirm control.refresh', err));
            void this.readCalendars();
        }
    }

    private onUnload(callback: () => void): void {
        this.unloading = true;
        this.clearTimeout(this.pollTimer);
        this.clearTimeout(this.updateTimer);
        this.stopController.abort(new Error('Adapter is stopping'));
        void this.setStateAsync('info.connection', false, true)
            .catch(() => {})
            .finally(callback);
    }

    /**
     * Switch an instance of version 1.23 or older from `schedule` to `daemon`.
     *
     * js-controller keeps `common.mode` and `common.schedule` of an existing instance during an update,
     * so the adapter must change the mode itself. The old schedule is converted into the poll interval.
     *
     * @returns true if the instance was changed and will be restarted by js-controller
     */
    private async migrateSchedule(): Promise<boolean> {
        const id = `system.adapter.${this.namespace}`;
        const obj = await this.getForeignObjectAsync(id);
        if (obj?.type !== 'instance' || obj.common.mode !== 'schedule') {
            return false;
        }

        // Do not overwrite an interval, which was already set by the user
        if (normalizeInterval(obj.native.pollInterval) === DEFAULT_INTERVAL) {
            this.config.pollInterval = scheduleToInterval(obj.common.schedule);
        }
        this.log.info(
            `The adapter runs permanently now. Schedule "${obj.common.schedule}" was replaced by a poll interval of ${this.config.pollInterval} minutes`,
        );

        // Two steps, because js-controller cancels the cron job only if the changed object still has the mode "schedule".
        // Otherwise it would try to start the running instance at every scheduled time until js-controller is restarted.
        // The second step must follow before js-controller creates the cron job again (after 2.5 seconds).
        await this.extendForeignObjectAsync(id, { native: { pollInterval: this.config.pollInterval } });
        await this.delay(1000);
        await this.extendForeignObjectAsync(id, { common: { mode: 'daemon' } });
        return true;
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

        const existing = new Map(states.map(state => [removeNamespace(state._id, this.namespace), state]));
        const existingNextEvents = [...existing.keys()].filter(id => id.startsWith(NEXT_EVENTS_PREFIX));
        existingNextEvents.forEach(id => existing.delete(id));
        await this.syncNextEvents(existingNextEvents);

        const configured = this.config.events.flatMap(config =>
            getUserEventsOfDays(config, days).map(event => ({ config, day: event.day, id: getEventStateId(event) })),
        );

        // The channels of today are in io-package.json
        const configuredDays = new Set(configured.filter(({ day }) => day > 0).map(({ day }) => day));
        const existingDays = await this.getDaysWithChannel();
        for (const day of configuredDays) {
            if (!existingDays.includes(day)) {
                await this.setObjectNotExistsAsync(`events.${day}`, getDayChannel(day));
            }
        }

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
        for (const day of existingDays) {
            if (!configuredDays.has(day)) {
                await this.delObjectAsync(`events.${day}`);
            }
        }

        // the order is important: the first days are processed first
        this.userEvents = this.config.events
            .filter(config => config.enabled)
            .flatMap(config => getUserEventsOfDays(config, days))
            .sort((a, b) => a.day - b.day);
        await Promise.all(this.userEvents.map(event => this.initUserEvent(event)));
    }

    /**
     * Create the states with the next date of the user events and remove those of deleted events.
     *
     * @param existing IDs of the existing states in `events.next`
     */
    private async syncNextEvents(existing: string[]): Promise<void> {
        for (const { name, enabled } of this.config.events) {
            const channel = getNextEventChannel(name);
            // Different names can have the same ID, e.g. "My event" and "Myevent"
            this.nextEvents.set(channel, [...(this.nextEvents.get(channel) ?? []), ...(enabled ? [name] : [])]);

            for (const [id, obj] of Object.entries(getNextEventObjects(name))) {
                if (!existing.includes(id)) {
                    await this.setObjectNotExistsAsync(id, obj);
                }
            }
        }

        const unused = existing
            .map(id => id.substring(0, id.lastIndexOf('.')))
            .filter(channel => !this.nextEvents.has(channel));
        for (const channel of new Set(unused)) {
            await this.delObjectAsync(channel, { recursive: true });
        }
    }

    /** Get the next days that already have a channel for user events, 1 is tomorrow. */
    private async getDaysWithChannel(): Promise<number[]> {
        const prefix = `${this.namespace}.events.`;
        const { rows } = await this.getObjectViewAsync('system', 'channel', {
            startkey: prefix,
            endkey: `${prefix}\u9999`,
        });
        return rows
            .map(({ id }) => id.substring(prefix.length))
            .filter(id => /^[1-9]\d*$/.test(id))
            .map(Number);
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

    /** Download all calendars, calculate the states and plan the next download. */
    private async readCalendars(): Promise<void> {
        if (this.unloading) {
            return;
        }
        if (this.reading) {
            // the calendar could have been changed after it was downloaded
            this.readAgain = true;
            return;
        }
        this.reading = true;
        this.readAgain = false;
        this.clearTimeout(this.pollTimer);

        let failed = false;
        try {
            // only calendars with a URL are read, so only they can fail
            const calendars = (this.config.calendars || []).filter(calendar => calendar.url);
            this.occurrences.length = calendars.length;
            const results = await Promise.all(calendars.map((calendar, index) => this.readCalendar(calendar, index)));
            failed = results.includes(false);

            // without any data keep the states of the last run
            if (!calendars.length || this.occurrences.some(occurrences => occurrences)) {
                await this.updateStates();
            } else if (!this.unloading) {
                this.log.info('All calendars could not be processed, do not clean up events');
            }
            if (!this.unloading) {
                await this.setStateChangedAsync('info.connection', !failed, true);
            }
        } catch (err) {
            failed = true;
            this.logStateError('Cannot process calendars', err);
        }

        this.reading = false;
        if (this.readAgain) {
            void this.readCalendars();
        } else if (!this.unloading) {
            const delay = getPollDelay(this.config.pollInterval, failed);
            this.log.debug(`Next download of the calendars in ${Math.round(delay / 60000)} minutes`);
            this.pollTimer = this.setTimeout(() => void this.readCalendars(), delay);
        }
    }

    /**
     * Read one calendar and expand its events. After an error the events of the last download are still used.
     *
     * @param calendar configured calendar
     * @param index index of the calendar in the list of occurrences
     * @returns false if the calendar could not be read
     */
    private async readCalendar(calendar: CalendarConfig, index: number): Promise<boolean> {
        const label = getCalendarLabel(calendar);
        this.log.debug(`reading calendar ${label}, color: ${calendar.color}`);

        let filter: RegExp | null = null;
        try {
            filter = buildFilter(calendar.filter, calendar.filterregex);
        } catch (e) {
            this.log.error(`invalid filter ${calendar.filter}: ${String(e)}`);
        }

        let content: string;
        let isCached: boolean;
        try {
            ({ content, isCached } = await loadCalendar(this, calendar, this.stopController.signal));
        } catch (err) {
            if (!this.unloading) {
                this.log.warn(`Error reading calendar ${label}: ${err instanceof Error ? err.message : String(err)}`);
            }
            return false;
        }
        if (this.unloading) {
            return true;
        }
        if (!content) {
            // an empty file is a calendar without events, so the states of the events are reset
            this.log.warn(`Error reading calendar ${label}: file is empty`);
            this.occurrences[index] = [];
            return true;
        }
        if (!isCalendarData(content)) {
            this.log.warn(`Error reading calendar ${label}: not a calendar file (BEGIN:VCALENDAR missing)`);
            return false;
        }
        this.log.debug(`Calendar ${label} read successfully`);

        let data: CalendarResponse | undefined;
        try {
            data = await parseCalendar(content);
        } catch (err) {
            // a broken file must count as error, so the event states are not reset
            this.log.warn(`Cannot parse calendar ${label}: ${String(err)}`);
            return false;
        }
        if (this.unloading) {
            return true;
        }

        const now = new Date();
        const context: ProcessingContext = {
            calendarName: calendar.name,
            filter,
            now,
            previewStart: this.getPreviewStart(now),
            // The events are evaluated until the next download, so expand more days than displayed
            previewEnd: getPreviewEnd(now, (parseInt(String(this.config.daysPreview), 10) || 0) + EXTRA_PREVIEW_DAYS),
        };
        this.log.debug(
            `checkICal: startpreview - ${context.previewStart.toString()}, endpreview - ${context.previewEnd.toString()}`,
        );

        const occurrences = await this.expandCalendar(data ?? {}, context);
        if (!this.unloading) {
            this.occurrences[index] = occurrences;
        }
        return !isCached;
    }

    /**
     * Get the start of the displayed time window.
     *
     * @param now current time
     */
    private getPreviewStart(now: Date): Date {
        return startOfDay(now, -Number(this.config.daysPast));
    }

    /**
     * Expand all events of a calendar.
     *
     * @param data parsed calendar, the entries are removed while processing to free the memory
     * @param context time window and settings
     * @returns all occurrences that can be displayed until the next download
     */
    private async expandCalendar(data: CalendarResponse, context: ProcessingContext): Promise<Occurrence[]> {
        const result: Occurrence[] = [];
        let processedEntries = 0;
        for (const key of Object.keys(data)) {
            if (processedEntries++ % ENTRIES_PER_BATCH === 0) {
                await new Promise(resolve => setImmediate(resolve));
                if (this.unloading) {
                    return [];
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
                for (const occurrence of this.expandEvent(entry, context)) {
                    result.push(occurrence);
                }
            }
        }
        return result;
    }

    /**
     * Get all occurrences of an event in the time window.
     *
     * @param entry event of the calendar
     * @param context time window and settings
     */
    private expandEvent(entry: VEvent, context: ProcessingContext): Occurrence[] {
        const event = withEnd(entry);
        if (event.rrule === undefined) {
            const occurrence = this.prepareOccurrence(event, context, ' ');
            return occurrence ? [occurrence] : [];
        }

        const eventLength = getEventLength(event);
        // events that started earlier can still be running
        const today = startOfDay(context.now).getTime();
        const from = new Date(Math.min(today, today - eventLength, context.previewStart.getTime()));

        const events = this.getOccurrences(event, from, context.previewEnd).map(start =>
            this.createOccurrence(event, start, eventLength),
        );
        // events that were moved into the time window from a date outside of it
        for (const changed of getChangedOccurrencesOutside(event, from, context.previewEnd)) {
            events.push(withEnd(cloneEvent(changed)));
        }
        return events.flatMap(
            occurrence => (occurrence && this.prepareOccurrence(occurrence, context, ' rrule ')) ?? [],
        );
    }

    /**
     * Get the start dates of a recurring event in the time window.
     *
     * @param event recurring event
     * @param from start of the time window
     * @param previewEnd end of the time window
     */
    private getOccurrences(event: CalendarEvent, from: Date, previewEnd: Date): Date[] {
        let dates: Date[] = [];
        try {
            dates = event.rrule!.between(from, previewEnd, true);
            dates = includeSeriesStart(dates, event.start, from, previewEnd, event.datetype === 'date');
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
        if (isExcludedDate(event, start)) {
            this.log.debug(`   exclude ${start.toString()}`);
            return null;
        }

        const changed = findChangedOccurrence(event, start);
        if (changed) {
            this.log.debug(`   different recurring found replaced with Event:${changed.start.toString()}`);
            return withEnd(cloneEvent(changed));
        }

        // Copy the event before changing occurrence-specific top-level properties.
        // Keep parser-owned values such as RRule instances intact.
        return Object.assign(cloneEvent(event), { start, end });
    }

    /**
     * Prepare one event for the evaluation. All changes of the event are made here, as it is evaluated many times.
     *
     * @param event single event or one occurrence of a recurring event
     * @param context time window and settings
     * @param rule type of the event in the table
     * @returns the occurrence or null if it is filtered out or not needed until the next download
     */
    private prepareOccurrence(event: CalendarEvent, context: ProcessingContext, rule: string): Occurrence | null {
        const { calendarName, previewStart, previewEnd } = context;

        const summary = getText(event.summary);

        // If not start point => ignore it
        if (!event.start) {
            return null;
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
            const content = `SUMMARY:${summary}\nDESCRIPTION:${getText(event.description)}\nLOCATION:${getText(event.location)}`;
            // a filter with the flag "g" remembers the last position
            context.filter.lastIndex = 0;
            if (context.filter.test(content)) {
                this.log.debug(`Event filtered using ${context.filter.toString()} by content: ${content}`);
                return null;
            }
        }

        if (event.start > previewEnd || (event.start < previewStart && event.end < previewStart)) {
            this.log.debug(
                `Event ${JSON.stringify(rule)} ${summary} at ${event.start.toString()} filtered out, because it does not belong to the time interval`,
            );
            return null;
        }
        return { calendarName, event, summary, fullDay, rule };
    }

    /**
     * Set the user events for one occurrence and add it to the table if it is displayed now and not hidden.
     *
     * @param occurrence single event or one occurrence of a recurring event
     * @param now time of the calculation
     */
    private async processOccurrence(occurrence: Occurrence, now: Date): Promise<void> {
        const { calendarName, event, summary, fullDay, rule } = occurrence;
        const { start, end } = event;
        const activeEnd = getActiveEnd(event);
        const previewStart = this.getPreviewStart(now);
        // end of the last preview day, so events later on that day are included (#754)
        const previewEnd = getPreviewEnd(now, this.config.daysPreview);
        const label = `Event (${fullDay ? 'full day' : 'time'}) ${JSON.stringify(rule)} ${summary} at ${start.toString()}`;

        let inTimeWindow = start < now && activeEnd > now;
        if (fullDay) {
            inTimeWindow ||= (start < previewEnd && start >= previewStart) || (end > previewStart && end <= previewEnd);
        } else {
            // Without configured past days an event that already ended is not shown.
            // With daysPast > 0 the past window applies to events with a time as well, so they stay
            // visible until previewStart, exactly like full day events do.
            const pastLimit = Number(this.config.daysPast) > 0 ? previewStart : now;
            inTimeWindow ||=
                (start >= previewStart && start < previewEnd && activeEnd >= pastLimit) ||
                (activeEnd >= pastLimit && activeEnd <= previewEnd);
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
            _section: event.description && getText(event.description),
            _IDID: event.uid,
            _allDay: fullDay,
            _private: event.class === 'PRIVATE',
            _rule: rule,
            location: getText(event.location),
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

    /**
     * Calculate all states from the stored events and plan the next calculation.
     *
     * @returns resolves after the states were written
     */
    private updateStates(): Promise<void> {
        this.updateQueue = this.updateQueue.then(() => this.calculateStates());
        return this.updateQueue;
    }

    private async calculateStates(): Promise<void> {
        if (this.unloading) {
            return;
        }
        this.clearTimeout(this.updateTimer);
        const occurrences = this.occurrences.flatMap(calendar => calendar ?? []);
        const now = new Date();
        try {
            this.tableEntries = [];
            for (const event of this.userEvents) {
                event.processed = false;
            }
            for (const occurrence of occurrences) {
                await this.processOccurrence(occurrence, now);
            }
            await this.writeNextEvents(occurrences, now);
            await this.displayDates(now);
        } catch (err) {
            this.logStateError('Cannot update states', err);
        }
        if (!this.unloading) {
            // Based on the time of this calculation, so a change in the meantime is not missed
            const delay = getUpdateDelay(occurrences, now, this.config.replaceDates) - (Date.now() - now.getTime());
            this.updateTimer = this.setTimeout(() => void this.updateStates(), Math.max(delay, 1));
        }
    }

    /**
     * Write the states for the next event and for the next date of every user event.
     *
     * The start is written last, so the other states are already correct if a script is triggered by it.
     *
     * @param occurrences expanded events of all calendars
     * @param now time of the calculation
     */
    private async writeNextEvents(occurrences: Occurrence[], now: Date): Promise<void> {
        // The table is sorted by date
        const next = this.tableEntries.find(entry => entry._date > now);
        await this.setStateChangedAsync('data.next.title', next?.event ?? '', true);
        await this.setStateChangedAsync('data.next.location', getText(next?.location), true);
        await this.setStateChangedAsync('data.next.calendar', next?._calName ?? '', true);
        await this.setStateChangedAsync('data.next.end', next?._end.getTime() ?? null, true);
        await this.setStateChangedAsync('data.next.days', next ? getDaysUntil(next._date, now) : null, true);
        await this.setStateChangedAsync('data.next.start', next?._date.getTime() ?? null, true);

        const previewEnd = getPreviewEnd(now, this.config.daysPreview);
        const upcoming = occurrences
            .filter(({ event }) => event.start > now && event.start <= previewEnd)
            .sort((a, b) => a.event.start.getTime() - b.event.start.getTime());
        for (const [channel, names] of this.nextEvents) {
            const start = upcoming
                .find(({ summary }) => names.some(name => this.isNameMatching(summary, name)))
                ?.event.start.getTime();
            await this.setStateChangedAsync(
                `${channel}.days`,
                start === undefined ? null : getDaysUntil(start, now),
                true,
            );
            await this.setStateChangedAsync(`${channel}.start`, start ?? null, true);
        }
    }

    private async displayDates(now: Date): Promise<void> {
        const counters = { yesterday: 0, today: 0, tomorrow: 0 };
        const isOnDay = (entry: TableEntry, day: number): boolean =>
            entry._end > startOfDay(now, day) && entry._date < startOfDay(now, day + 1);
        for (const entry of this.tableEntries) {
            counters.yesterday += Number(isOnDay(entry, -1));
            counters.today += Number(isOnDay(entry, 0));
            counters.tomorrow += Number(isOnDay(entry, 1));
        }

        // Set not processed events to false. This must be done before data.table is written,
        // because other adapters read the events as soon as data.table is written
        for (const event of this.userEvents) {
            if (!event.processed && event.state) {
                event.state = false;
                const id = getEventStateId(event);
                this.log.info(`Set ${id} to false`);
                await this.setStateAsync(id, { val: false, ack: true });
                await this.writeTargetState(event, false);
            }
        }

        const table = stringifyTable(this.tableEntries);
        this.log.debug(`Dates array (data.table): ${table}`);

        // Written even without a change: other adapters use the timestamp to check if the data is up to date
        await this.setStateAsync('data.table', { val: table, ack: true });
        await this.setStateAsync('data.html', { val: formatHtmlList(this, this.tableEntries), ack: true });
        await this.setStateAsync('data.text', { val: formatTextList(this, this.tableEntries), ack: true });
        await this.setStateAsync('data.count', { val: counters.today, ack: true });
        await this.setStateAsync('data.countTomorrow', { val: counters.tomorrow, ack: true });
        await this.setStateAsync('data.countYesterday', { val: counters.yesterday, ack: true });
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
            return event.start <= now && now <= getActiveEnd(event);
        case 'later':
            return event.start > now && event.start < startOfDay(now, 1);
        default:
            return (
                getActiveEnd(event) > startOfDay(now, userEvent.day) && event.start < startOfDay(now, userEvent.day + 1)
            );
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
