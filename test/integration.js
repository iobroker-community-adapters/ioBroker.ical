'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const { tests, IntegrationTestHarness } = require('@iobroker/testing');

const setupIcsToday = require(__dirname + '/lib/setupIcsToday');
const setupIcsEvent = require(__dirname + '/lib/setupIcsEvent');
const setupIcsFilter = require(__dirname + '/lib/setupIcsFilter');
const setupIcsFilterRegex = require(__dirname + '/lib/setupIcsFilterRegex');
const setupIcsForceFullDay = require(__dirname + '/lib/setupIcsForceFullDay');
const setupIcsRecurring = require(__dirname + '/lib/setupIcsRecurring');
const setupIcsPast = require(__dirname + '/lib/setupIcsPast');

async function startAdapterAndWaitForStop(harness) {
    return new Promise(resolve => {
        harness.startAdapterAndWait()
            .then(() => {
                // Wait for adapter stop
                harness.on('stateChange', async (id, state) => {
                    if (
                        id === `system.adapter.${harness.adapterName}.0.alive` &&
                        state &&
                        state.val === false
                    ) {
                        setTimeout(() => {
                            resolve(true);
                        }, 2000);
                    }
                });
            });
    });
}

// Run integration tests - See https://github.com/ioBroker/testing for a detailed explanation and further options
tests.integration(path.join(__dirname, '..'), {
    allowedExitCodes: [11],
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

                return startAdapterAndWaitForStop(harness);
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

                return startAdapterAndWaitForStop(harness);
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

                return startAdapterAndWaitForStop(harness);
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

                return startAdapterAndWaitForStop(harness);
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

                return startAdapterAndWaitForStop(harness);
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

                return startAdapterAndWaitForStop(harness);
            });

            it('Check event table', async function () {

                const stateDataTable = await harness.states.getStateAsync(`${harness.adapterName}.0.data.table`);
                const eventTable = JSON.parse(stateDataTable.val);

                assert.ok(Array.isArray(eventTable));
                assert.ok(eventTable.length >= 25); // 364 days preview, every 2 weeks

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

                return startAdapterAndWaitForStop(harness);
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
