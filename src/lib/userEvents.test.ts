import assert from 'node:assert/strict';
import { getDayChannel, getEventStateId, removeNamespace, shrinkStateName } from './userEvents';

describe('userEvents', () => {
    it('removes characters that are not allowed in state IDs', () => {
        assert.equal(shrinkStateName('My "event" [1]'), 'Myevent1');
        assert.equal(shrinkStateName('***'), 'onlySpecialCharacters');
    });

    it('creates state IDs', () => {
        assert.equal(getEventStateId({ day: 0, type: 'now', name: 'My event' }), 'events.0.now.Myevent');
        assert.equal(getEventStateId({ day: 3, type: null, name: 'My event' }), 'events.3.Myevent');
    });

    it('names the channels of the next days', () => {
        const getName = (day: number): string => (getDayChannel(day).common.name as ioBroker.Translated).en;
        assert.equal(getName(1), 'Events of tomorrow (controlled by calendar)');
        assert.equal(getName(10), 'Events in 10 days (controlled by calendar)');
    });

    it('removes only the namespace from an ID and not a part of the name', () => {
        assert.equal(removeNamespace('ical.0.events.1.Medicalcheck', 'ical.0'), 'events.1.Medicalcheck');
        assert.equal(removeNamespace('ical.10.events.0.now.A', 'ical.10'), 'events.0.now.A');
    });
});
