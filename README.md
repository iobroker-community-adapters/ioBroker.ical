![Logo](admin/ical.png)
# ioBroker.ical

![Number of Installations](http://iobroker.live/badges/ical-installed.svg)
![Number of Installations](http://iobroker.live/badges/ical-stable.svg)
[![NPM version](http://img.shields.io/npm/v/iobroker.ical.svg)](https://www.npmjs.com/package/iobroker.ical)

![Test and Release](https://github.com/iobroker-community-adapters/ioBroker.ical/workflows/Test%20and%20Release/badge.svg)
[![Translation status](https://weblate.iobroker.net/widgets/adapters/-/ical/svg-badge.svg)](https://weblate.iobroker.net/engage/adapters/?utm_source=widget)
[![Downloads](https://img.shields.io/npm/dm/iobroker.ical.svg)](https://www.npmjs.com/package/iobroker.ical)

ioBroker.ical is an adapter for the ioBroker automation platform focusing on iCalendar files, widely used for storing and sharing calendar data. It allows users to read and parse iCalendar files locally or from a specified URL.  

With ioBroker.ical, you can perform various actions based on calendar events, such as triggering smart home devices, sending notifications, or executing specific scripts or routines. For example, you could create automation rules that turn on the lights when a particular event is about to start or send a reminder notification for an upcoming appointment.

## Documentation

[🇺🇸 Documentation](./docs/en/README.md)

[🇩🇪 Dokumentation](./docs/de/README.md)

## Sentry

**This adapter uses Sentry libraries to automatically report exceptions and code errors to the developers.** For more details and for information how to disable the error reporting see [Sentry-Plugin Documentation](https://github.com/ioBroker/plugin-sentry#plugin-sentry)! Sentry reporting is used starting with js-controller 3.0.

<!-- 
## Todo
* fix timezone stuff in tests
-->

## Changelog
<!--
	Placeholder for the next version (at the beginning of the line):
	### **WORK IN PROGRESS**
-->
### **WORK IN PROGRESS**
* (Schimi1983) The first date of a recurring series is always shown, even if the recurrence rule does not return it
* (Schimi1983) The adapter runs permanently now (mode `daemon` instead of `schedule`): event states and `data.*` change exactly when an event starts or ends and at midnight
* (Schimi1983) The calendars are downloaded in a configurable interval instead of at fixed times. The schedule of existing instances is converted automatically during the first start
* (Schimi1983) Added `control.refresh` to read the calendars immediately and `info.connection`
* (Schimi1983) States are only written if their value has changed
* (Schimi1983) A single date of a series is also shown if it was moved from a day outside of the displayed period (#987)

### 1.23.0 (2026-12-26)
* (GermanBluefox) The adapter was converted to TypeScript. It must be built before it runs, so it can only be installed from npm and no longer directly from GitHub
* (GermanBluefox) Events that last several days show the number of days (e.g. "+2") on the last days of a month too
* (GermanBluefox) Locations from Outlook are shown in data.text as text and no longer as "[object Object]"
* (GermanBluefox) A changed date of a recurring event is no longer mixed up with another changed date of the same series
* (GermanBluefox) User events with "ical" in the name (e.g. "Medical check") are no longer created again with every start

### 1.22.1 (2026-12-26)
* (Schimi1983) The start of a recurring series is available again in data.table (`_object.rrule.origOptions.dtstart`), it was missing since the update of node-ical (#869)
* (Schimi1983) Fixed translations of the remaining time of running events: correct Russian plural forms, Italian/French/Spanish no longer use "left" as a direction, Portuguese texts added
* (Schimi1983) Fixed Russian texts for "in 3-6 days" (were one day off) and "four weeks left"
* (Schimi1983) Polish can be selected as language for the HTML output

### 1.22.0 (2026-12-19)
* (Schimi1983) Calendar links starting with webcal:// (e.g. Apple iCloud) are supported now (#604)
* (Schimi1983) Events later on the last preview day are recognized now, "later" also works with 0 preview days (#754)
* (Schimi1983) An HTML page (e.g. a login page) is no longer read as an empty calendar, the cached calendar is used instead and the event states keep their values
* (Schimi1983) Unreadable calendars and failed writes to configured target states are logged now
* (Schimi1983) Event titles in data.html are escaped now, so calendar texts cannot inject HTML or scripts into visualizations
* (Schimi1983) Calendar passwords are no longer readable by other adapters (protectedNative)
* (GermanBluefox) Fixed 'get state error: Connection is closed' warning on scheduled runs (#630)
* (copilot) Adapter requires node.js >= 22.19.0 now
* (GermanBluefox) Updated node-ical from 0.27.3 to 0.27.7 and @iobroker/adapter-core to 3.5.0

### 1.21.2 (2026-10-03)
* (jens-maus) Change common.role to value for count data points
* (jens-maus) Remove obsolete json-schema dependency
* (jens-maus) Convert translations to short i18n format
* (jens-maus) Bump iobroker/testing to 6.3.0
* (jens-maus) Update node-ical from 0.27.2 to 0.27.3

### 1.21.1 (2026-09-13)
* (jens-maus) Update node-ical from 0.27.1 to 0.27.2
* (typhosj) Events with a time are kept for the configured past days as well (daysPast)

[Older changelogs can be found there](CHANGELOG_OLD.md)

## License

The MIT License (MIT)


Copyright (c) 2026 iobroker-community-adapters <iobroker-community-adapters@gmx.de>  
Copyright (c) 2014-2025, bluefox <dogafox@gmail.com>

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
