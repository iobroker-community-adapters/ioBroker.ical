import assert from 'node:assert/strict';
import { isCalendarData } from './isCalendarData';

describe('isCalendarData', () => {
    it('accepts iCalendar content', () => {
        assert.ok(isCalendarData('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n'));
        assert.ok(isCalendarData(Buffer.from('begin:vcalendar\nend:vcalendar')));
    });

    it('rejects HTML pages, empty and unrelated content', () => {
        assert.ok(!isCalendarData('<!DOCTYPE html><html><body>Login</body></html>'));
        assert.ok(!isCalendarData('garbage text'));
        assert.ok(!isCalendarData(''));
        assert.ok(!isCalendarData(undefined));
        assert.ok(!isCalendarData(null));
    });
});
