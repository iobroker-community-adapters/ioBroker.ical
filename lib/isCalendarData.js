'use strict';

/**
 * Check if downloaded or read content is an iCalendar file.
 *
 * Servers sometimes answer with HTTP 200 and an HTML page (e.g. a login page after
 * the password was changed or a session expired). node-ical parses such content
 * without an error into an empty calendar, which would reset all event states.
 *
 * @param {string|Buffer|undefined|null} data content to check
 * @returns {boolean} true if the content contains a VCALENDAR block
 */
function isCalendarData(data) {
    if (!data) {
        return false;
    }
    return /BEGIN:VCALENDAR/i.test(data.toString());
}

module.exports = isCalendarData;
