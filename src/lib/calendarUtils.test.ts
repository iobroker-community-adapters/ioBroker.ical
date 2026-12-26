import assert from 'node:assert/strict';
import {
    getCalendarLabel,
    getPreviewEnd,
    includeSeriesStart,
    isRemoteUrl,
    maskUrl,
    normalizeCalendarUrl,
} from './calendarUtils';

describe('calendarUtils', () => {
    describe('getPreviewEnd', () => {
        it('ends today at 23:59:59.999 with 0 preview days (#754)', () => {
            const now = new Date(2026, 10, 21, 10, 30, 0);
            const end = getPreviewEnd(now, 0);
            assert.equal(end.getFullYear(), 2026);
            assert.equal(end.getMonth(), 10);
            assert.equal(end.getDate(), 21);
            assert.equal(end.getHours(), 23);
            assert.equal(end.getMinutes(), 59);
            assert.equal(end.getSeconds(), 59);
            assert.equal(end.getMilliseconds(), 999);
            // an event later today must be inside the window
            assert.ok(new Date(2026, 10, 21, 22, 0, 0) < end);
        });

        it('includes the whole last preview day', () => {
            const now = new Date(2026, 10, 21, 18, 0, 0);
            const end = getPreviewEnd(now, '7');
            assert.equal(end.getDate(), 28);
            assert.equal(end.getHours(), 23);
            assert.ok(new Date(2026, 10, 28, 20, 0, 0) < end);
            assert.ok(new Date(2026, 10, 29, 0, 0, 0) > end);
        });

        it('handles month change and invalid values', () => {
            const now = new Date(2026, 11, 30, 12, 0, 0);
            assert.equal(getPreviewEnd(now, 3).getMonth(), 0);
            assert.equal(getPreviewEnd(now, 3).getDate(), 2);
            assert.equal(getPreviewEnd(now, '').getDate(), 30);
            assert.equal(now.getHours(), 12, 'input date must not be changed');
        });
    });

    describe('normalizeCalendarUrl / isRemoteUrl', () => {
        it('converts webcal:// and webcals:// to https:// (#604)', () => {
            assert.equal(
                normalizeCalendarUrl('webcal://p01-caldav.icloud.com/published/2/abc'),
                'https://p01-caldav.icloud.com/published/2/abc',
            );
            assert.equal(normalizeCalendarUrl('WEBCALS://example.com/cal.ics'), 'https://example.com/cal.ics');
            assert.ok(isRemoteUrl(normalizeCalendarUrl('webcal://example.com/cal.ics')));
        });

        it('keeps http(s) URLs and file names unchanged', () => {
            assert.equal(normalizeCalendarUrl('https://example.com/a.ics'), 'https://example.com/a.ics');
            assert.equal(normalizeCalendarUrl('http://example.com/a.ics'), 'http://example.com/a.ics');
            assert.equal(normalizeCalendarUrl('/opt/iobroker/cal.ics'), '/opt/iobroker/cal.ics');
            assert.equal(normalizeCalendarUrl(' https://example.com/a.ics '), 'https://example.com/a.ics');
            assert.ok(isRemoteUrl('HTTPS://example.com/a.ics'));
            assert.ok(!isRemoteUrl('/opt/iobroker/cal.ics'));
            assert.ok(!isRemoteUrl('holidays.ics'));
        });
    });

    describe('maskUrl / getCalendarLabel', () => {
        it('only shows the server of a URL', () => {
            const masked = 'https://example.com:8443/***';
            assert.equal(maskUrl('https://example.com:8443/ical/private-abc/basic.ics?token=def#x'), masked);
            assert.equal(maskUrl(' https://user:pass@example.com:8443/a b.ics'), masked);
            assert.equal(maskUrl('webcal://example.com/abc'), 'webcal://example.com/***');
            assert.equal(maskUrl('https://exa mple.com/private-abc'), '*** (invalid URL)');
        });

        it('hides mistyped URLs', () => {
            for (const url of [
                'example.com/private-abc/basic.ics',
                'localhost:5232/private-abc',
                '192.168.1.5/remote.php/private-abc',
                'https:/example.com/private-abc',
                'https:example.com/private-abc',
                'ttps//example.com/private-abc',
                '//example.com/private-abc',
            ]) {
                assert.equal(maskUrl(url), '*** (invalid URL)', url);
            }
        });

        it('keeps file names', () => {
            for (const file of [
                '',
                'holidays.ics',
                'data/cal.ics',
                './data/cal.ics',
                '../cal.ics',
                '/opt/iobroker/cal.ics',
                '/opt/my.data/cal.ics',
                'C:\\iobroker\\cal.ics',
                'C:/iobroker/cal.ics',
                '\\\\nas\\share\\cal.ics',
            ]) {
                assert.equal(maskUrl(file), file);
            }
        });

        it('contains the name of the calendar', () => {
            assert.equal(
                getCalendarLabel({ name: 'Family', url: 'https://example.com/abc' }),
                '"Family" (https://example.com/***)',
            );
        });
    });

    describe('includeSeriesStart', () => {
        const from = new Date(2026, 11, 18);
        const to = new Date(2026, 11, 28);

        it('adds DTSTART if the rule returns no date (e.g. UNTIL before DTSTART)', () => {
            const start = new Date(2026, 11, 20);
            const dates = includeSeriesStart([], start, from, to, true);
            assert.deepEqual(
                dates.map(d => d.getTime()),
                [start.getTime()],
            );
        });

        it('does not duplicate DTSTART that is already an occurrence', () => {
            const start = new Date(2026, 11, 20, 8, 0);
            const next = new Date(2026, 11, 21, 8, 0);
            const dates = includeSeriesStart([new Date(start), next], start, from, to, false);
            assert.equal(dates.length, 2);
        });

        it('compares all-day events by local date', () => {
            const start = new Date(2026, 11, 20);
            const sameDayOtherTime = new Date(2026, 11, 20, 1, 0);
            assert.equal(includeSeriesStart([sameDayOtherTime], start, from, to, true).length, 1);
        });

        it('ignores DTSTART outside of the window', () => {
            const start = new Date(2026, 0, 1);
            assert.deepEqual(includeSeriesStart([], start, from, to, true), []);
        });

        it('keeps the dates sorted', () => {
            const start = new Date(2026, 11, 20, 8, 0);
            const later = new Date(2026, 11, 22, 8, 0);
            const dates = includeSeriesStart([later], start, from, to, false);
            assert.deepEqual(
                dates.map(d => d.getTime()),
                [start.getTime(), later.getTime()],
            );
        });
    });
});
