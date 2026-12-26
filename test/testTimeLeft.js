'use strict';

const assert = require('node:assert/strict');
const { formatTimeLeft } = require('../lib/timeLeft');

describe('timeLeft', () => {
    it('keeps the previous output for en, de and nl', () => {
        assert.equal(formatTimeLeft(1, 'day', 'en'), ' 1 day left');
        assert.equal(formatTimeLeft(3, 'day', 'en'), ' 3 days left');
        assert.equal(formatTimeLeft(5, 'hour', 'de'), 'Noch 5 Stunden');
        assert.equal(formatTimeLeft(1, 'minute', 'de'), 'Noch 1 Minute');
        assert.equal(formatTimeLeft(2, 'day', 'nl'), 'nog 2 dagen over');
    });

    it('uses correct Russian plural forms', () => {
        assert.equal(formatTimeLeft(1, 'day', 'ru'), ' 1 день осталось');
        assert.equal(formatTimeLeft(2, 'day', 'ru'), ' 2 дня осталось');
        assert.equal(formatTimeLeft(5, 'day', 'ru'), ' 5 дней осталось');
        assert.equal(formatTimeLeft(11, 'day', 'ru'), ' 11 дней осталось');
        assert.equal(formatTimeLeft(21, 'hour', 'ru'), ' 21 час осталось');
        assert.equal(formatTimeLeft(23, 'hour', 'ru'), ' 23 часа осталось');
        assert.equal(formatTimeLeft(12, 'minute', 'ru'), ' 12 минут осталось');
        assert.equal(formatTimeLeft(44, 'minute', 'ru'), ' 44 минуты осталось');
    });

    it('uses correct Polish plural forms', () => {
        assert.equal(formatTimeLeft(1, 'hour', 'pl'), 'Jeszcze 1 godzina');
        assert.equal(formatTimeLeft(3, 'hour', 'pl'), 'Jeszcze 3 godziny');
        assert.equal(formatTimeLeft(21, 'minute', 'pl'), 'Jeszcze 21 minut');
        assert.equal(formatTimeLeft(22, 'minute', 'pl'), 'Jeszcze 22 minuty');
    });

    it('does not translate "left" as a direction', () => {
        assert.equal(formatTimeLeft(3, 'day', 'it'), 'Ancora 3 giorni');
        assert.equal(formatTimeLeft(3, 'day', 'fr'), 'Encore 3 jours');
        assert.equal(formatTimeLeft(1, 'day', 'es'), 'Queda 1 día');
        assert.equal(formatTimeLeft(4, 'hour', 'es'), 'Quedan 4 horas');
        assert.equal(formatTimeLeft(1, 'day', 'pt'), 'Falta 1 dia');
        assert.equal(formatTimeLeft(6, 'day', 'pt'), 'Faltam 6 dias');
    });

    it('falls back to English for unknown languages', () => {
        assert.equal(formatTimeLeft(2, 'hour', 'xx'), ' 2 hours left');
        assert.equal(formatTimeLeft(2, 'hour', ''), ' 2 hours left');
    });
});
