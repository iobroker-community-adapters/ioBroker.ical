import { startOfDay } from './dateUtils';
import { formatDate } from './formatDate';
import { getText } from './getText';
import { escapeHtml, safeCssColor } from './htmlEscape';
import type { AdapterContext, TableEntry } from './types';

/** Style of events depending on the day. The HTML is part of data.html, so do not change it. */
const HIGHLIGHTS = {
    today: {
        prefix: '<span style="font-weight: bold; color: red"><span class="icalWarn',
        style: 'font-weight:normal',
        separator: ';color:',
        color: 'red',
        inner: '<span class="icalWarn2 iCal-NAME2">',
    },
    tomorrow: {
        prefix: '<span style="font-weight: bold; color: orange"><span class="icalPreWarn',
        style: 'font-weight: normal',
        separator: '; color:',
        color: ' orange',
        inner: "<span class='icalPreWarn2 iCal-NAME2'>",
    },
    dayAfter: {
        prefix: '<span style="font-weight: bold; color: yellow"><span class="icalPrePreWarn',
        style: 'font-weight: normal',
        separator: '; color:',
        color: ' yellow',
        inner: "<span class='icalPrePreWarn2 iCal-NAME2'>",
    },
};

/**
 * Get the HTML around the date of an event.
 *
 * @param config configuration of the adapter
 * @param date start of the event
 * @param calendarColor color of the calendar
 * @param calendarName name of the calendar
 */
function colorizeDate(
    config: ioBroker.AdapterConfig,
    date: Date,
    calendarColor: string,
    calendarName: string,
): { prefix: string; suffix: string } {
    // only the first space is replaced: existing CSS of users depends on these class names
    const name = (calendarName || '').replace(' ', '_');
    const normalPrefix = `<span style="font-weight: bold${config.defColor ? `; color: ${config.defColor}` : ''}"><span class="icalNormal`;

    if (!config.colorize) {
        return { prefix: `${normalPrefix} iCal-${name}">`, suffix: '</span>' };
    }

    const now = new Date();
    const day = startOfDay(date).getTime();
    let highlight: (typeof HIGHLIGHTS)[keyof typeof HIGHLIGHTS] | undefined;
    if (day <= startOfDay(now).getTime()) {
        highlight = HIGHLIGHTS.today;
    } else if (day === startOfDay(now, 1).getTime()) {
        highlight = HIGHLIGHTS.tomorrow;
    } else if (day === startOfDay(now, 2).getTime()) {
        highlight = HIGHLIGHTS.dayAfter;
    }

    const { style, separator, inner } = highlight ?? {
        style: 'font-weight: normal',
        separator: '; color:',
        inner: "<span class='icalNormal2 iCal-NAME2'>",
    };
    // If configured every calendar has own color
    const color = config.everyCalOneColor ? calendarColor : (highlight?.color ?? config.defColor);

    return {
        prefix: `${highlight?.prefix ?? normalPrefix} iCal-${name}">`,
        suffix: `</span></span><span style="${style}${color ? `${separator}${color}` : ''}">${inner.replace('NAME', () => name)}`,
    };
}

/**
 * Create the content of data.html.
 *
 * @param adapter adapter instance
 * @param entries sorted events
 */
export function formatHtmlList(adapter: AdapterContext, entries: TableEntry[]): string {
    const { config } = adapter;
    return entries
        .map(entry => {
            const date = formatDate(adapter, entry._date, entry._end, entry._allDay);
            const calendar = config.calendars.find(cal => cal.name === entry._calName);
            const color = calendar ? calendar.color : config.defColor;
            const { prefix, suffix } = colorizeDate(config, entry._date, color, entry._calName);

            let colorBox = '';
            if (config.addColorBox) {
                // COLOR comes from the calendar, only accept plain color values
                const eventColor = (entry._object as { color?: unknown }).color;
                colorBox = `<span style="background: ${safeCssColor(eventColor, color)};">&nbsp;&nbsp;&nbsp;&nbsp;</span>&nbsp;`;
            }

            return `${prefix}${colorBox}${date.text}${suffix} ${escapeHtml(entry.event)}</span>${config.colorize ? '</span>' : ''}`;
        })
        .join('<br/>\n');
}

/**
 * Create the content of data.text.
 *
 * @param adapter adapter instance
 * @param entries sorted events
 */
export function formatTextList(adapter: AdapterContext, entries: TableEntry[]): string {
    return entries
        .map(entry => {
            const date = formatDate(adapter, entry._date, entry._end, entry._allDay);
            return `${date.text} ${entry.event} ${getText(entry.location)}`;
        })
        .join('\n');
}
