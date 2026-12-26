'use strict';

const assert = require('node:assert/strict');
const ical = require('node-ical');
const { stringifyTable } = require('../lib/serializeTable');

const ICS = [
    'BEGIN:VCALENDAR',
    'BEGIN:VEVENT',
    'UID:birthday-1',
    'DTSTART;VALUE=DATE:19830312',
    'DTEND;VALUE=DATE:19830313',
    'RRULE:FREQ=YEARLY',
    'SUMMARY:Birthday',
    'END:VEVENT',
    'END:VCALENDAR',
    '',
].join('\r\n');

describe('serializeTable', () => {
    it('keeps the start of a recurring series in data.table (#869)', () => {
        const event = Object.values(ical.sync.parseICS(ICS)).find(e => e.type === 'VEVENT');
        const table = JSON.parse(stringifyTable([{ event: 'Birthday', _object: event }]));
        const rrule = table[0]._object.rrule;
        assert.equal(rrule.origOptions.dtstart, '1983-03-12T00:00:00.000Z');
        assert.equal(rrule.origOptions.freq, 'YEARLY');
        assert.match(rrule.rule, /RRULE:FREQ=YEARLY/);
    });

    it('leaves events without recurrence unchanged', () => {
        const entry = { event: 'Single', _object: { summary: 'Single', rrule: undefined }, _rule: 'x' };
        assert.equal(stringifyTable([entry]), JSON.stringify([entry]));
    });
});
