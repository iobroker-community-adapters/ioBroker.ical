// This file extends the AdapterConfig type from "@iobroker/types"
// Keep it in sync with "native" in io-package.json

/** Checkboxes of old installations can be stored as text ("true"/"false") */
type LegacyBoolean = boolean | 'true' | 'false';

/** Configured calendar */
export interface CalendarConfig {
    name: string;
    url: string;
    user: string;
    pass: string;
    /** "ignore" was used by old versions */
    sslignore: LegacyBoolean | 'ignore' | '';
    color: string;
    filter: string;
    filterregex: LegacyBoolean;
}

/** Configured user event */
export interface UserEventConfig {
    name: string;
    enabled: LegacyBoolean;
    /** ID of the state that is controlled by the event */
    id: string;
    on: string;
    off: string;
    display: LegacyBoolean;
    /** Missing in very old installations */
    ack?: boolean;
}

// Augment the globally declared type ioBroker.AdapterConfig
declare global {
    namespace ioBroker {
        interface AdapterConfig {
            /** Minutes between two downloads of the calendars */
            pollInterval: number;
            daysPreview: number | string;
            daysPast: number | string;
            colorize: boolean;
            defColor: string;
            fulltime: string;
            dataPaddingWithZeros: boolean;
            replaceDates: boolean;
            language: string;
            everyCalOneColor: boolean;
            forceFullday: boolean;
            hideYear: boolean;
            arrowAlreadyStarted: boolean;
            ignoreCaseInEventname: boolean;
            exactMatchInEventname: boolean;
            addColorBox: boolean;
            calendars: CalendarConfig[];
            customUserAgentEnabled: boolean;
            customUserAgent: string;
            events: UserEventConfig[];
        }
    }
}
