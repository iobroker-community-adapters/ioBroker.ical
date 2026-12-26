'use strict';

const fs = require('node:fs');
const { DateTime } = require('luxon');

const fileName = __dirname + '/../data/recurring.ics';

module.exports.getInstanceConfig = function() {
    return {
        native: {
            daysPreview: 364,
            daysPast: 0,
            fulltime: '',
            replaceDates: false,
            hideYear: true,
            calendars: [
                {
                    name: 'calendar-recurring',
                    url: fileName,
                    user: '',
                    pass: '',
                    sslignore: 'ignore',
                    color: 'orange'
                }
            ],
            events: []
        }
    };
};

module.exports.setup = function () {
    if (fs.existsSync(fileName)) {
        fs.unlinkSync(fileName);
    }

    const d0 = DateTime.local(2021, 3, 17); // Wendnesday
    const m0 = d0.toFormat('MM');
    const day0 = d0.toFormat('dd');

    let data = fs.readFileSync(__dirname + '/../data/calender_head_template.ics').toString();

    data += 'X-WR-CALNAME:Integration Test Calendar\n';
    data += 'X-WR-TIMEZONE:' + d0.zoneName + '\n';

    data += 'BEGIN:VEVENT\n';
    data += 'CREATED:20231226T123051Z\n';
    data += 'DTSTAMP:20231226T123142Z\n';
    data += 'LAST-MODIFIED:20231226T123142Z\n';
    data += 'SEQUENCE:0\n';
    data += 'UID:0c876b6e-67aa-43ca-908a-78998c459c75\n';
    data += 'DTSTART:' + d0.toFormat('yyyy') + m0 + day0 + 'T060000\n';
    data += 'DTEND:' + d0.toFormat('yyyy') + m0 + day0 + 'T080000\n';
    data += 'STATUS:CONFIRMED\n';
    data += 'SUMMARY:everyTwoWeeks\n';
    data += 'RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=WE\n';
    data += 'END:VEVENT\n';

    // weekly event since 10 weeks, one date was moved from yesterday to tomorrow
    const yesterday = DateTime.now().startOf('day').minus({ days: 1 });
    const tomorrow = yesterday.plus({ days: 2 });
    const first = yesterday.minus({ weeks: 10 });

    data += 'BEGIN:VEVENT\n';
    data += 'DTSTAMP:20231226T123142Z\n';
    data += 'UID:5f0ce1a0-2f5e-4a53-9f5c-3a4b8f0f7a11\n';
    data += 'DTSTART:' + first.toFormat('yyyyMMdd') + 'T100000\n';
    data += 'DTEND:' + first.toFormat('yyyyMMdd') + 'T110000\n';
    data += 'SUMMARY:weekly\n';
    data += 'RRULE:FREQ=WEEKLY\n';
    data += 'END:VEVENT\n';
    data += 'BEGIN:VEVENT\n';
    data += 'DTSTAMP:20231226T123142Z\n';
    data += 'UID:5f0ce1a0-2f5e-4a53-9f5c-3a4b8f0f7a11\n';
    data += 'RECURRENCE-ID:' + yesterday.toFormat('yyyyMMdd') + 'T100000\n';
    data += 'DTSTART:' + tomorrow.toFormat('yyyyMMdd') + 'T120000\n';
    data += 'DTEND:' + tomorrow.toFormat('yyyyMMdd') + 'T130000\n';
    data += 'SUMMARY:weekly moved\n';
    data += 'END:VEVENT\n';

    data += 'END:VCALENDAR\n';

    fs.writeFileSync(fileName, data);
};
