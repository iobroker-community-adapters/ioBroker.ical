import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { formatDate } from './formatDate';
import type { AdapterContext } from './types';

const config = { dataPaddingWithZeros: true, arrowAlreadyStarted: true, language: 'en' } as ioBroker.AdapterConfig;

function format(now: Date, start: Date, end: Date, options: Partial<ioBroker.AdapterConfig> = {}): string {
    mock.timers.enable({ apis: ['Date'], now });
    try {
        const adapter = { config: { ...config, ...options }, log: { debug: () => {} } } as unknown as AdapterContext;
        return formatDate(adapter, start, end, false).text;
    } finally {
        mock.timers.reset();
    }
}

describe('formatDate', () => {
    it('shows the time range of an event', () => {
        const text = format(new Date(2026, 0, 5, 12), new Date(2026, 0, 7, 9, 5), new Date(2026, 0, 7, 10));
        assert.equal(text, '07.01.2026 09:05-10:00');
    });

    it('replaces the date of the next days and running events', () => {
        const now = new Date(2026, 0, 5, 12);
        const options = { replaceDates: true };
        assert.equal(format(now, new Date(2026, 0, 6, 9), new Date(2026, 0, 6, 10), options), 'Tomorrow 09:00-10:00');
        assert.equal(format(now, new Date(2026, 0, 5, 9), new Date(2026, 0, 5, 14), options), ' 2 hours left');
    });

    it('shows the number of days for long events on every day of the month', () => {
        // on the 31st, a date in February was calculated as a date in March
        for (const today of [15, 31]) {
            const text = format(new Date(2026, 0, today, 12), new Date(2026, 1, 10, 10), new Date(2026, 1, 12, 11));
            assert.equal(text, '10.02.2026 10:00-11:00+2');
        }
    });
});
