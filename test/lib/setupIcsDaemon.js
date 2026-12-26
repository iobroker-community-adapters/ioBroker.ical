'use strict';

const fs = require('node:fs');
const { newDate } = require('./setupDate');

const fileName = __dirname + '/../data/daemon.ics';

module.exports.getInstanceConfig = function () {
    return {
        native: {
            daysPreview: 1,
            daysPast: 0,
            replaceDates: true,
            calendars: [
                {
                    name: 'calendar-daemon',
                    url: fileName,
                    user: '',
                    pass: '',
                    sslignore: 'ignore',
                    color: 'orange',
                },
            ],
            events: [
                {
                    name: 'DaemonEvent',
                    enabled: true,
                    display: true,
                },
                {
                    name: 'DaemonTrigger',
                    enabled: true,
                    display: true,
                },
            ],
        },
    };
};

module.exports.remove = function () {
    if (fs.existsSync(fileName)) {
        fs.unlinkSync(fileName);
    }
};

/**
 * Create a calendar with one event of 5 seconds. Today it also contains an event without duration, which is
 * already running and ends at the same time.
 *
 * @param {number} days 0: the event starts in 15 seconds, 1: the same time tomorrow
 * @returns {{start: number, end: number}} time of the event in ms
 */
module.exports.setup = function (days) {
    const start = newDate().plus({ days, seconds: 15 }).startOf('second');
    const end = start.plus({ seconds: 5 });
    const format = "yyyyMMdd'T'HHmmss'Z'";

    let data = fs.readFileSync(__dirname + '/../data/calender_head_template.ics').toString();
    data += 'BEGIN:VEVENT\n';
    data += `DTSTART:${start.toUTC().toFormat(format)}\n`;
    data += `DTEND:${end.toUTC().toFormat(format)}\n`;
    data += 'DTSTAMP:20111213T124028Z\n';
    data += 'UID:daemon@iobroker.ical\n';
    data += 'SUMMARY:DaemonEvent\n';
    data += 'END:VEVENT\n';
    if (!days) {
        // Events without duration are active for one minute
        const trigger = end.minus({ minutes: 1 }).toUTC().toFormat(format);
        data += 'BEGIN:VEVENT\n';
        data += `DTSTART:${trigger}\n`;
        data += `DTEND:${trigger}\n`;
        data += 'DTSTAMP:20111213T124028Z\n';
        data += 'UID:trigger@iobroker.ical\n';
        data += 'SUMMARY:DaemonTrigger\n';
        data += 'END:VEVENT\n';
    }
    data += 'END:VCALENDAR\n';
    fs.writeFileSync(fileName, data);

    return { start: start.toMillis(), end: end.toMillis() };
};
