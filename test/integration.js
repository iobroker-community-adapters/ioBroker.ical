'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const path = require('node:path');
const { tests, IntegrationTestHarness } = require('@iobroker/testing');

const setupIcsToday = require(__dirname + '/lib/setupIcsToday');
const setupIcsEvent = require(__dirname + '/lib/setupIcsEvent');
const setupIcsFilter = require(__dirname + '/lib/setupIcsFilter');
const setupIcsFilterRegex = require(__dirname + '/lib/setupIcsFilterRegex');
const setupIcsForceFullDay = require(__dirname + '/lib/setupIcsForceFullDay');
const setupIcsRecurring = require(__dirname + '/lib/setupIcsRecurring');
const setupIcsPast = require(__dirname + '/lib/setupIcsPast');
const setupIcsDaemon = require(__dirname + '/lib/setupIcsDaemon');

/**
 * Start the adapter and wait until all states are written.
 *
 * info.connection is written after all other states
 */
async function startAdapterAndWaitForData(harness) {
    await harness.startAdapterAndWait(true);
}

async function waitForState(harness, id, val, timeout) {
    const end = Date.now() + timeout;
    while (Date.now() < end) {
        const state = await harness.states.getStateAsync(id);
        if (state && state.val === val) {
            return state;
        }
        await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error(`${id} did not change to ${val}`);
}

// Run integration tests - See https://github.com/ioBroker/testing for a detailed explanation and further options
tests.integration(path.join(__dirname, '..'), {
    defineAdditionalTests({ suite }) {

        suite('Test Today', getHarness => {
            /**
             * @type {IntegrationTestHarness}
             */
            let harness;
            before(async function () {
                this.timeout(60000);

                setupIcsToday.setup();

                harness = getHarness();
                harness.changeAdapterConfig(harness.adapterName, setupIcsToday.getInstanceConfig());

                return startAdapterAndWaitForData(harness);
            });

            it('Check event count', async function () {

                /*
                    * TestEvent
                    * MyEvent BlaEvent
                    * FulldayWithSameDate
                    * Today Event
                    * SameDay
                */
                const stateDataCount = await harness.states.getStateAsync(`${harness.adapterName}.0.data.count`);
                assert.equal(stateDataCount.val, 5);

                /*
                    * TestEvent
                    * MyEvent BlaEvent
                    * MorgenVoll
                    * Reminder
                    * InDay2
                    * TestUserEvent1
                    * OverEvent
                */
                const stateDataCountTomorrow = await harness.states.getStateAsync(`${harness.adapterName}.0.data.countTomorrow`);
                assert.equal(stateDataCountTomorrow.val, 7);

            });

            it('Check data table', async function () {

                const stateVacationEventToday = await harness.states.getStateAsync(`${harness.adapterName}.0.events.0.today.Vacation`);
                assert.equal(stateVacationEventToday.val, true);

                const stateMyEventToday = await harness.states.getStateAsync(`${harness.adapterName}.0.events.0.today.MyEvent`);
                assert.equal(stateMyEventToday.val, true);

                const stateTestEventToday = await harness.states.getStateAsync(`${harness.adapterName}.0.events.0.today.TestEvent`);
                assert.equal(stateTestEventToday.val, true);

                const stateInDayEventToday = await harness.states.getStateAsync(`${harness.adapterName}.0.events.0.today.InDayEvent`);
                assert.equal(stateInDayEventToday.val, false);

                const stateDataTable = await harness.states.getStateAsync(`${harness.adapterName}.0.data.table`);
                const dataTableObj = JSON.parse(stateDataTable.val);

                assert.equal(dataTableObj[0].event, 'TestEvent');
                assert.equal(dataTableObj[0]._section, 'TestEvent');
                assert.ok(dataTableObj[0].date.startsWith('&#8594; '), dataTableObj[0].date);
                assert.ok(dataTableObj[0].date.endsWith('. 02:00'), dataTableObj[0].date);
                assert.equal(dataTableObj[0]._allDay, false);
                assert.equal(dataTableObj[0].location, 'Test-Location');

                assert.equal(dataTableObj[1].event, 'Today Event');
                assert.equal(dataTableObj[1]._section, 'Today Event');
                assert.ok(!dataTableObj[1].date.includes('&#8594; '));
                assert.ok(dataTableObj[1].date.endsWith('. 00:00'), dataTableObj[1].date);
                assert.equal(dataTableObj[1]._allDay, true);

                assert.equal(dataTableObj[2].event, 'MyEvent BlaEvent');
                assert.equal(dataTableObj[2]._section, 'MyEvent BlaEvent');
                assert.ok(dataTableObj[2].date.startsWith('&#8594; '), dataTableObj[2].date);
                assert.ok(dataTableObj[2].date.endsWith('. 00:00'), dataTableObj[2].date);
                assert.equal(dataTableObj[2]._allDay, true);

                assert.equal(dataTableObj[3].event, 'FulldayWithSameDate');
                assert.equal(dataTableObj[3]._section, 'FulldayWithSameDate');
                assert.ok(dataTableObj[3].date.endsWith('. 00:00'), dataTableObj[3].date);
                assert.equal(dataTableObj[3]._allDay, true);

                assert.equal(dataTableObj[4].event, 'SameDay');
                assert.equal(dataTableObj[4]._section, 'SameDay');
                assert.ok(dataTableObj[4].date.endsWith('59'), dataTableObj[4].date);
                // assert.ok(dataTableObj[4].date.endsWith('. 23:58-23:59'), dataTableObj[4].date); TZ Conversion, TODO
                assert.equal(dataTableObj[4]._allDay, false);

                assert.equal(dataTableObj[5].event, 'MorgenVoll');
                assert.equal(dataTableObj[5]._section, 'MorgenVoll');
                assert.ok(dataTableObj[5].date.endsWith('. 00:00-00:00'), dataTableObj[5].date);
                assert.equal(dataTableObj[5]._allDay, true);

                assert.equal(dataTableObj[6].event, 'Reminder');
                assert.equal(dataTableObj[6]._section, 'Reminder');
                assert.ok(dataTableObj[6].date.endsWith('. 10:00'), dataTableObj[6].date);
                assert.equal(dataTableObj[6]._allDay, false);

                assert.equal(dataTableObj[7].event, 'InDay2');
                assert.equal(dataTableObj[7]._section, 'InDay2');
                assert.ok(dataTableObj[7].date.endsWith('. 18:00-20:00'), dataTableObj[7].date);
                assert.equal(dataTableObj[7]._allDay, false);

                assert.equal(dataTableObj[8].event, 'TestUserEvent1');
                assert.equal(dataTableObj[8]._section, 'TestUserEvent1');
                assert.ok(dataTableObj[8].date.endsWith(':30'), dataTableObj[8].date);
                //assert.ok(dataTableObj[8].date.endsWith('. 19:30-20:30'), dataTableObj[8].date); TZ Conversion, TODO
                assert.equal(dataTableObj[8]._allDay, false);

                assert.equal(dataTableObj[9].event, 'OverEvent');
                assert.equal(dataTableObj[9]._section, 'OverEvent');
                assert.ok(dataTableObj[9].date.endsWith('. 22:00-02:00'), dataTableObj[9].date);
                assert.ok(!dataTableObj[9].date.includes('+1'));
                assert.equal(dataTableObj[9]._allDay, false);

            });
        });

        suite('Test Event', getHarness => {
            /**
             * @type {IntegrationTestHarness}
             */
            let harness;
            before(async function () {
                this.timeout(60000);

                setupIcsEvent.setup();

                harness = getHarness();
                harness.changeAdapterConfig(harness.adapterName, setupIcsEvent.getInstanceConfig());

                // Left over from a configuration with more preview days
                await harness.objects.setObjectAsync(`${harness.adapterName}.0.events.9`, { type: 'channel', common: { name: 'old' }, native: {} });
                // Left over from an event that was deleted in the configuration
                const old = `${harness.adapterName}.0.events.next.Old`;
                await harness.objects.setObjectAsync(old, { type: 'channel', common: { name: 'old' }, native: {} });
                await harness.objects.setObjectAsync(`${old}.start`, { type: 'state', common: { name: 'old', type: 'number', role: 'date.start', read: true, write: false }, native: {} });
                await harness.states.setStateAsync(`${old}.start`, { val: 1, ack: true });

                return startAdapterAndWaitForData(harness);
            });

            it('Every object has a parent object', async function () {
                const prefix = `${harness.adapterName}.0.`;
                const { rows } = await harness.objects.getObjectListAsync({ startkey: prefix, endkey: `${prefix}\u9999` });
                const ids = rows.map(row => row.id);
                assert.ok(ids.includes(`${prefix}events.2.EventNow`));

                const missing = ids
                    .map(id => id.substring(0, id.lastIndexOf('.')))
                    .filter(parent => parent.length >= prefix.length && !ids.includes(parent));
                assert.deepEqual([...new Set(missing)], []);
                assert.ok(!ids.includes(`${prefix}events.9`), 'channel without events was not removed');
                assert.deepEqual(ids.filter(id => id.includes('.next.Old')), []);
                assert.ok(!(await harness.states.getStateAsync(`${prefix}events.next.Old.start`)));
            });

            it('Writes the next event and the next date of every user event', async function () {
                const getValue = async id => (await harness.states.getStateAsync(`${harness.adapterName}.0.${id}`)).val;
                const table = JSON.parse(await getValue('data.table'));
                const start = new Date(table.find(entry => entry.event === 'EventLater')._date).getTime();

                assert.equal(await getValue('data.next.title'), 'EventLater');
                assert.equal(await getValue('data.next.start'), start);
                assert.ok(await getValue('data.next.end') > start);
                assert.equal(await getValue('data.next.location'), '');
                assert.equal(await getValue('data.next.calendar'), 'calendar-event');
                assert.equal(await getValue('data.next.days'), 0);

                assert.equal(await getValue('events.next.EventLater.start'), start);
                assert.equal(await getValue('events.next.EventLater.days'), 0);
                const day2 = table.find(entry => entry.event === 'EventNextDay2')._date;
                assert.equal(await getValue('events.next.EventNextDay2.start'), new Date(day2).getTime());
                assert.equal(await getValue('events.next.EventNextDay2.days'), 2);
                // Already started, disabled and after the last preview day
                for (const name of ['EventNow', 'EventDisabled', 'EventNextDay3']) {
                    assert.equal(await getValue(`events.next.${name}.start`), null, name);
                    assert.equal(await getValue(`events.next.${name}.days`), null, name);
                }
            });

            it('Check event count', async function () {

                const stateDataCount = await harness.states.getStateAsync(`${harness.adapterName}.0.data.count`);
                assert.equal(stateDataCount.val, 3);

                const stateDataCountTomorrow = await harness.states.getStateAsync(`${harness.adapterName}.0.data.countTomorrow`);
                assert.equal(stateDataCountTomorrow.val, 1);

            });

            const eventTests = [
                {name: 'ical.0.events.0.later.EventThreeDays', value: false},
                {name: 'ical.0.events.0.today.EventThreeDays', value: true},
                {name: 'ical.0.events.0.now.EventThreeDays', value: true},
                {name: 'ical.0.events.1.EventThreeDays', value: true},
                {name: 'ical.0.events.2.EventThreeDays', value: false},
                {name: 'ical.0.events.0.later.EventNow', value: false},
                {name: 'ical.0.events.0.today.EventNow', value: true},
                {name: 'ical.0.events.0.now.EventNow', value: true},
                {name: 'ical.0.events.1.EventNow', value: false},
                {name: 'ical.0.events.2.EventNow', value: false},
                {name: 'ical.0.events.0.later.EventDisabled', value: undefined},
                {name: 'ical.0.events.0.today.EventDisabled', value: undefined},
                {name: 'ical.0.events.0.now.EventDisabled', value: undefined},
                {name: 'ical.0.events.1.EventDisabled', value: undefined},
                {name: 'ical.0.events.2.EventDisabled', value: undefined},
                {name: 'ical.0.events.0.later.EventLater', value: true},
                {name: 'ical.0.events.0.today.EventLater', value: true},
                {name: 'ical.0.events.0.now.EventLater', value: false},
                {name: 'ical.0.events.1.EventLater', value: false},
                {name: 'ical.0.events.2.EventLater', value: false},
                {name: 'ical.0.events.0.later.EventNextDay1', value: false},
                {name: 'ical.0.events.0.today.EventNextDay1', value: false},
                {name: 'ical.0.events.0.now.EventNextDay1', value: false},
                {name: 'ical.0.events.1.EventNextDay1', value: true},
                {name: 'ical.0.events.2.EventNextDay1', value: false},
                {name: 'ical.0.events.0.later.EventNextDay2', value: false},
                {name: 'ical.0.events.0.today.EventNextDay2', value: false},
                {name: 'ical.0.events.0.now.EventNextDay2', value: false},
                {name: 'ical.0.events.1.EventNextDay2', value: false},
                {name: 'ical.0.events.2.EventNextDay2', value: true},
                {name: 'ical.0.events.0.later.EventNextDay3', value: false},
                {name: 'ical.0.events.0.today.EventNextDay3', value: false},
                {name: 'ical.0.events.0.now.EventNextDay3', value: false},
                {name: 'ical.0.events.1.EventNextDay3', value: false},
                {name: 'ical.0.events.2.EventNextDay3', value: false}
            ];

            for (const event of eventTests) {
                it(`Checking event "${event.name}"`, function (done) {

                    harness.states.getState(event.name, function (err, state) {
                        assert.ok(!err);
                        if (event.value === undefined) {
                            assert.equal(state, null);
                        } else {
                            assert.equal(state.val, event.value);
                        }

                        done();
                    });

                });
            }
        });

        suite('Test Filter', getHarness => {
            /**
             * @type {IntegrationTestHarness}
             */
            let harness;
            before(async function () {
                this.timeout(60000);

                setupIcsFilter.setup();

                harness = getHarness();
                harness.changeAdapterConfig(harness.adapterName, setupIcsFilter.getInstanceConfig());

                return startAdapterAndWaitForData(harness);
            });

            it('Check event count', async function () {

                const stateDataCount = await harness.states.getStateAsync(`${harness.adapterName}.0.data.count`);
                assert.equal(stateDataCount.val, 0);

                const stateDataCountTomorrow = await harness.states.getStateAsync(`${harness.adapterName}.0.data.countTomorrow`);
                assert.equal(stateDataCountTomorrow.val, 1);

            });

            it('Check data table', async function () {

                const stateDataTable = await harness.states.getStateAsync(`${harness.adapterName}.0.data.table`);
                const dataTableObj = JSON.parse(stateDataTable.val);

                assert.equal(dataTableObj[0].event, 'Test-Filter-Summary-4');
                assert.equal(dataTableObj[0]._section, 'Test-Filter-Description-4');
                assert.equal(dataTableObj[0].location, 'Test-Filter-Location-4');

            });
        });

        suite('Test Filter Regex', getHarness => {
            /**
             * @type {IntegrationTestHarness}
             */
            let harness;
            before(async function () {
                this.timeout(60000);

                setupIcsFilterRegex.setup();

                harness = getHarness();
                harness.changeAdapterConfig(harness.adapterName, setupIcsFilterRegex.getInstanceConfig());

                return startAdapterAndWaitForData(harness);
            });

            it('Check event count', async function () {

                const stateDataCount = await harness.states.getStateAsync(`${harness.adapterName}.0.data.count`);
                assert.equal(stateDataCount.val, 0);

                const stateDataCountTomorrow = await harness.states.getStateAsync(`${harness.adapterName}.0.data.countTomorrow`);
                assert.equal(stateDataCountTomorrow.val, 1);

            });

            it('Check data table', async function () {

                const stateDataTable = await harness.states.getStateAsync(`${harness.adapterName}.0.data.table`);
                const dataTableObj = JSON.parse(stateDataTable.val);

                assert.equal(dataTableObj[0].event, 'Test-Filter-Summary-4');
                assert.equal(dataTableObj[0]._section, 'Test-Filter-Description-4');
                assert.equal(dataTableObj[0].location, 'Test-Filter-Location-4');

            });
        });

        suite('Test Force Full Day', getHarness => {
            /**
             * @type {IntegrationTestHarness}
             */
            let harness;
            before(async function () {
                this.timeout(60000);

                setupIcsForceFullDay.setup();

                harness = getHarness();
                harness.changeAdapterConfig(harness.adapterName, setupIcsForceFullDay.getInstanceConfig());

                return startAdapterAndWaitForData(harness);
            });

            it('Check event count', async function () {

                const stateDataCount = await harness.states.getStateAsync(`${harness.adapterName}.0.data.count`);
                assert.equal(stateDataCount.val, 4);

                const stateDataCountTomorrow = await harness.states.getStateAsync(`${harness.adapterName}.0.data.countTomorrow`);
                assert.equal(stateDataCountTomorrow.val, 7);

            });

            it('Check data table', async function () {

                const stateDataTable = await harness.states.getStateAsync(`${harness.adapterName}.0.data.table`);
                const dataTableObj = JSON.parse(stateDataTable.val);

                assert.equal(dataTableObj[0].date.substr(0, 8), '&#8594; ');
                assert.ok(!dataTableObj[0].date.includes('. 00:00'));
                assert.equal(dataTableObj[0].event, 'TestEvent');
                assert.equal(dataTableObj[0]._section, 'TestEvent');
                assert.equal(dataTableObj[0]._allDay, true);

                assert.ok(!dataTableObj[1].date.includes('. 00:00'));
                assert.equal(dataTableObj[1].date.indexOf('. 00:00'), -1);
                assert.equal(dataTableObj[1].event, 'Today Event');
                assert.equal(dataTableObj[1]._section, 'Today Event');
                assert.equal(dataTableObj[1]._allDay, true);

                assert.equal(dataTableObj[2].date.substr(0, 8), '&#8594; ');
                assert.ok(!dataTableObj[2].date.includes('. 00:00'));
                assert.equal(dataTableObj[2].event, 'MyEvent BlaEvent');
                assert.equal(dataTableObj[2]._section, 'MyEvent BlaEvent');
                assert.equal(dataTableObj[2]._allDay, true);

                assert.ok(!dataTableObj[3].date.includes('. 23:58-23:59'));
                assert.equal(dataTableObj[3].event, 'SameDay');
                assert.equal(dataTableObj[3]._section, 'SameDay');
                assert.equal(dataTableObj[3]._allDay, true);

                assert.ok(!dataTableObj[4].date.includes('. 22:00-02:00+1'));
                assert.equal(dataTableObj[4].event, 'OverEvent');
                assert.equal(dataTableObj[4]._section, 'OverEvent');
                assert.equal(dataTableObj[4]._allDay, true);

                assert.ok(!dataTableObj[5].date.includes('. 00:00'));
                assert.equal(dataTableObj[5].event, 'MorgenVoll');
                assert.equal(dataTableObj[5]._section, 'MorgenVoll');
                assert.equal(dataTableObj[5]._allDay, true);

                assert.ok(!dataTableObj[6].date.includes('. 18:00-20:00'));
                assert.equal(dataTableObj[6].event, 'InDay2');
                assert.equal(dataTableObj[6]._section, 'InDay2');
                assert.equal(dataTableObj[6]._allDay, true);

                assert.ok(!dataTableObj[7].date.includes('. 10:00'));
                assert.equal(dataTableObj[7].event, 'Reminder');
                assert.equal(dataTableObj[7]._section, 'Reminder');
                assert.equal(dataTableObj[7]._allDay, true);

                assert.ok(!dataTableObj[8].date.includes('. 19:30-20:30'));
                assert.equal(dataTableObj[8].event, 'TestUserEvent1');
                assert.equal(dataTableObj[8]._section, 'TestUserEvent1');
                assert.equal(dataTableObj[8]._allDay, true);

            });
        });

        suite('Test Recurring', getHarness => {
            /**
             * @type {IntegrationTestHarness}
             */
            let harness;
            before(async function () {
                this.timeout(60000);

                setupIcsRecurring.setup();

                harness = getHarness();
                harness.changeAdapterConfig(harness.adapterName, setupIcsRecurring.getInstanceConfig());

                return startAdapterAndWaitForData(harness);
            });

            it('Check event table', async function () {

                const stateDataTable = await harness.states.getStateAsync(`${harness.adapterName}.0.data.table`);
                const eventTable = JSON.parse(stateDataTable.val);

                assert.ok(Array.isArray(eventTable));
                assert.ok(eventTable.filter(entry => entry.event === 'everyTwoWeeks').length >= 25); // 364 days preview, every 2 weeks

            });

            it('Shows a date that was moved from yesterday to tomorrow', async function () {

                const stateDataTable = await harness.states.getStateAsync(`${harness.adapterName}.0.data.table`);
                const moved = JSON.parse(stateDataTable.val).filter(entry => entry.event === 'weekly moved');

                assert.equal(moved.length, 1);
                assert.ok(moved[0].date.endsWith('. 12:00-13:00'), moved[0].date);

            });
        });

        suite('Test Past', getHarness => {
            /**
             * @type {IntegrationTestHarness}
             */
            let harness;
            before(async function () {
                this.timeout(60000);

                setupIcsPast.setup();

                harness = getHarness();
                harness.changeAdapterConfig(harness.adapterName, setupIcsPast.getInstanceConfig());

                return startAdapterAndWaitForData(harness);
            });

            it('Check event table', async function () {

                /*
                    * PastFulldayEvent (yesterday, full day)
                    * PastTimedEvent (yesterday, with time, already over)
                    * FutureTimedEvent (tomorrow, with time)
                    * TooOldEvent is five days old and out of daysPast = 2
                */
                const stateDataTable = await harness.states.getStateAsync(`${harness.adapterName}.0.data.table`);
                const eventTable = JSON.parse(stateDataTable.val);

                assert.ok(Array.isArray(eventTable));
                assert.deepEqual(eventTable.map(entry => entry.event), [
                    'PastFulldayEvent',
                    'PastTimedEvent',
                    'FutureTimedEvent',
                ]);

                assert.equal(eventTable[1]._allDay, false);
                assert.ok(eventTable[1].date.endsWith('. 10:00-11:00'), eventTable[1].date);

                const stateDataCountYesterday = await harness.states.getStateAsync(`${harness.adapterName}.0.data.countYesterday`);
                assert.equal(stateDataCountYesterday.val, 2);

            });
        });

        suite('Test Daemon', getHarness => {
            /**
             * @type {IntegrationTestHarness}
             */
            let harness;
            let event;
            before(async function () {
                this.timeout(60000);

                event = setupIcsDaemon.setup(0);

                harness = getHarness();
                await harness.changeAdapterConfig(harness.adapterName, setupIcsDaemon.getInstanceConfig());

                return startAdapterAndWaitForData(harness);
            });

            it('Switches the event at its start and end without reading the calendar again', async function () {
                this.timeout(60000);
                // The calendar cannot be read anymore
                setupIcsDaemon.remove();

                const written = [];
                harness.on('stateChange', id => written.push(id));

                const table = `${harness.adapterName}.0.data.table`;
                const id = `${harness.adapterName}.0.events.0`;
                assert.equal((await harness.states.getStateAsync(`${id}.now.DaemonEvent`)).val, false);
                assert.equal((await harness.states.getStateAsync(`${id}.later.DaemonEvent`)).val, true);
                // Event without duration
                assert.equal((await harness.states.getStateAsync(`${id}.now.DaemonTrigger`)).val, true);
                const next = `${harness.adapterName}.0.data.next`;
                assert.equal((await harness.states.getStateAsync(`${next}.title`)).val, 'DaemonEvent');
                assert.equal((await harness.states.getStateAsync(`${next}.start`)).val, event.start);

                const started = await waitForState(harness, `${id}.now.DaemonEvent`, true, 30000);
                assert.ok(started.ts >= event.start && started.ts - event.start <= 1500, `started ${started.ts - event.start} ms late`);
                await waitForState(harness, `${id}.later.DaemonEvent`, false, 2000);
                await waitForState(harness, `${next}.start`, null, 2000);
                assert.equal((await harness.states.getStateAsync(`${next}.title`)).val, '');

                const ended = await waitForState(harness, `${id}.now.DaemonEvent`, false, 30000);
                assert.ok(ended.ts >= event.end && ended.ts - event.end <= 1500, `ended ${ended.ts - event.end} ms late`);
                await waitForState(harness, `${id}.now.DaemonTrigger`, false, 2000);
                // Not active anymore, so it is not displayed
                await waitForState(harness, table, '[]', 2000);
                // Other adapters read the events as soon as the table is written
                assert.ok(written.lastIndexOf(table) > written.lastIndexOf(`${id}.now.DaemonEvent`));
                assert.equal(harness.isAdapterRunning(), true);
            });

            it('Reads the calendar with control.refresh and keeps the events if it cannot be read', async function () {
                this.timeout(30000);
                const refresh = `${harness.adapterName}.0.control.refresh`;
                const connection = `${harness.adapterName}.0.info.connection`;
                const countTomorrow = `${harness.adapterName}.0.data.countTomorrow`;

                setupIcsDaemon.setup(1);
                await harness.states.setStateAsync(refresh, { val: true, ack: false });
                await waitForState(harness, countTomorrow, 1, 10000);
                assert.equal((await harness.states.getStateAsync(refresh)).ack, true);
                assert.equal((await harness.states.getStateAsync(connection)).val, true);

                setupIcsDaemon.remove();
                await harness.states.setStateAsync(refresh, { val: true, ack: false });
                await waitForState(harness, connection, false, 10000);
                assert.equal((await harness.states.getStateAsync(countTomorrow)).val, 1);
            });
        });

        suite('Test Refresh', getHarness => {
            let server;
            let requests = 0;
            let heldResponse;

            after(() => {
                server.closeAllConnections();
                server.close();
            });

            it('Reads the calendars again if control.refresh is set while they are read', async function () {
                this.timeout(60000);
                const calendar = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n';
                server = http.createServer((_req, res) => {
                    requests++;
                    if (requests === 2) {
                        heldResponse = res;
                    } else {
                        res.end(calendar);
                    }
                });
                await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

                const harness = getHarness();
                const refresh = `${harness.adapterName}.0.control.refresh`;
                const waitFor = async (condition, text) => {
                    const end = Date.now() + 10000;
                    while (!(await condition())) {
                        assert.ok(Date.now() < end, text);
                        await new Promise(resolve => setTimeout(resolve, 20));
                    }
                };
                await harness.changeAdapterConfig(harness.adapterName, {
                    native: {
                        calendars: [{ name: 'slow', url: `http://127.0.0.1:${server.address().port}/slow.ics` }],
                        events: [],
                    },
                });
                await startAdapterAndWaitForData(harness);
                assert.equal(requests, 1);
                const table = `${harness.adapterName}.0.data.table`;
                const { ts } = await harness.states.getStateAsync(table);

                await harness.states.setStateAsync(refresh, { val: true, ack: false });
                await waitFor(() => heldResponse, 'calendar is not read');

                await harness.states.setStateAsync(refresh, { val: true, ack: false });
                await waitFor(async () => (await harness.states.getStateAsync(refresh)).ack, 'refresh is not confirmed');
                assert.equal(requests, 2);

                heldResponse.end(calendar);
                await waitFor(() => requests === 3, 'calendar is not read again');

                // Other adapters use the timestamp to check if the data is up to date
                await waitFor(async () => (await harness.states.getStateAsync(table)).ts > ts, 'table is not written');
                assert.equal((await harness.states.getStateAsync(table)).val, '[]');
            });
        });

        suite('Test Migration', getHarness => {
            it('Converts the schedule of an existing instance', async function () {
                this.timeout(60000);
                const harness = getHarness();
                await harness.changeAdapterConfig(harness.adapterName, {
                    common: { mode: 'schedule', schedule: '14 0 * * *' },
                });
                await harness.startAdapterAndWait();

                const id = `system.adapter.${harness.adapterName}.0`;
                const end = Date.now() + 20000;
                let obj;
                do {
                    await new Promise(resolve => setTimeout(resolve, 200));
                    obj = await harness.objects.getObjectAsync(id);
                } while (obj.common.mode !== 'daemon' && Date.now() < end);

                assert.equal(obj.common.mode, 'daemon');
                assert.equal(obj.native.pollInterval, 1440);
                assert.ok(obj.native.calendars.length > 0);
            });
        });

        /*
         * TODO: Migrate
         * https://github.com/iobroker-community-adapters/ioBroker.ical/blob/v1.13.0/test/testAdapterFulltimeReplace.js
         * https://github.com/iobroker-community-adapters/ioBroker.ical/blob/v1.13.0/test/testAdapterNoColorize.js
         * https://github.com/iobroker-community-adapters/ioBroker.ical/blob/v1.13.0/test/testAdapterRecurringException.js
         * https://github.com/iobroker-community-adapters/ioBroker.ical/blob/v1.13.0/test/testAdapterRecurringFullDay.js
         * https://github.com/iobroker-community-adapters/ioBroker.ical/blob/v1.13.0/test/testAdapterRecurringInvalidTimezones.js
         * https://github.com/iobroker-community-adapters/ioBroker.ical/blob/v1.13.0/test/testAdapterRecurringWithoutTimezones.js
         * https://github.com/iobroker-community-adapters/ioBroker.ical/blob/v1.13.0/test/testAdapterReplaceDates.js
        */

    }
});
