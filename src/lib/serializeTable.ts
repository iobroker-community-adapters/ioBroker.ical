/**
 * Convert a recurrence rule into plain data for data.table.
 *
 * Since node-ical 0.22 the rule is a wrapper around rrule-temporal whose
 * public fields (origOptions, options) are getters. JSON.stringify skips
 * getters and serializes the Temporal internals as {}, so scripts lost
 * e.g. `_object.rrule.origOptions.dtstart` (start of the series).
 * This restores the fields of the former rrule.js object.
 *
 * @param rrule recurrence rule of an event
 * @returns plain object or the unchanged value
 */
function plainRrule(rrule: unknown): unknown {
    if (!rrule || typeof rrule !== 'object' || !('origOptions' in rrule)) {
        return rrule;
    }
    try {
        const rule = rrule as { origOptions: unknown; options: unknown; toString: () => string };
        return {
            origOptions: rule.origOptions,
            options: rule.options,
            rule: rule.toString(),
        };
    } catch {
        return undefined;
    }
}

/**
 * JSON.stringify for the events array written to data.table.
 *
 * @param entries events
 * @returns JSON string
 */
export function stringifyTable(entries: object[]): string {
    return JSON.stringify(entries, (key, value: unknown) => (key === 'rrule' ? plainRrule(value) : value));
}
