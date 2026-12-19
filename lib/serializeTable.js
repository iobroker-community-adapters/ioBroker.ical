'use strict';

/**
 * Convert a recurrence rule into plain data for data.table.
 *
 * Since node-ical 0.22 the rule is a wrapper around rrule-temporal whose
 * public fields (origOptions, options) are getters. JSON.stringify skips
 * getters and serializes the Temporal internals as {}, so scripts lost
 * e.g. `_object.rrule.origOptions.dtstart` (start of the series).
 * This restores the fields of the former rrule.js object.
 *
 * @param {any} rrule recurrence rule of an event
 * @returns {any} plain object or the unchanged value
 */
function plainRrule(rrule) {
    if (!rrule || typeof rrule !== 'object' || !('origOptions' in rrule)) {
        return rrule;
    }
    try {
        return {
            origOptions: rrule.origOptions,
            options: rrule.options,
            rule: rrule.toString(),
        };
    } catch {
        return undefined;
    }
}

/**
 * JSON.stringify for the events array written to data.table.
 *
 * @param {Array<object>} datesArray events
 * @returns {string} JSON string
 */
function stringifyTable(datesArray) {
    return JSON.stringify(datesArray, (key, value) => (key === 'rrule' ? plainRrule(value) : value));
}

module.exports = { stringifyTable };
