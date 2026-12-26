import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CalendarConfig } from './adapter-config';
import { getCalendarLabel, isRemoteUrl, maskUrl, normalizeCalendarUrl } from './calendarUtils';
import { isCalendarData } from './isCalendarData';
import { HttpError, REQUEST_TIMEOUT_MS, requestUrlInsecure } from './requestUrl';

/** Content of a calendar */
export interface LoadedCalendar {
    /** Content of the calendar file */
    content: string;
    /** True if the URL could not be read, so the content of the last successful download is used */
    isCached: boolean;
}

function hasControlChars(value: string): boolean {
    for (let i = 0; i < value.length; i++) {
        const charCode = value.charCodeAt(i);
        if (charCode <= 31 || charCode === 127) {
            return true;
        }
    }
    return false;
}

function shouldIgnoreSSL(sslignore: CalendarConfig['sslignore'] | undefined): boolean {
    return sslignore === 'ignore' || sslignore === 'true' || sslignore === true;
}

/**
 * Read a calendar from the files of the instance or from the file system.
 *
 * @param adapter adapter instance
 * @param fileName name of the file
 */
async function readCalendarFile(adapter: ioBroker.Adapter, fileName: string): Promise<string> {
    if (await adapter.fileExistsAsync(adapter.namespace, fileName)) {
        try {
            const ioFile = await adapter.readFileAsync(adapter.namespace, fileName);
            if (ioFile.file === null) {
                throw new Error('no content');
            }
            return ioFile.file.toString();
        } catch (e) {
            throw new Error(`Cannot read ioBroker file "${fileName}": ${String(e)}`);
        }
    }
    if (!fs.existsSync(fileName)) {
        throw new Error(`File does not exist: "${maskUrl(fileName)}"`);
    }
    try {
        return fs.readFileSync(fileName, 'utf-8');
    } catch (e) {
        throw new Error(`Cannot read file "${fileName}": ${String(e)}`);
    }
}

/**
 * Create the headers for the request of a calendar.
 *
 * @param adapter adapter instance
 * @param user user name, can be empty
 * @param pass password, can be empty
 */
function getHeaders(adapter: ioBroker.Adapter, user: string, pass: string): Record<string, string> {
    const headers: Record<string, string> = {};
    if (adapter.config.customUserAgentEnabled && adapter.config.customUserAgent) {
        if (hasControlChars(adapter.config.customUserAgent)) {
            throw new Error('Invalid custom user agent: contains line breaks');
        }
        headers['User-Agent'] = adapter.config.customUserAgent;
    }
    if (user) {
        if (hasControlChars(user) || hasControlChars(pass || '')) {
            throw new Error('Invalid authentication credentials: contains line breaks');
        }
        headers.Authorization = `Basic ${Buffer.from(`${user}:${pass || ''}`).toString('base64')}`;
    }
    return headers;
}

/**
 * Download a calendar with the built-in fetch.
 *
 * @param adapter adapter instance
 * @param url URL to request
 * @param headers request headers
 * @param signal cancels the download if the adapter stops
 */
async function fetchUrl(
    adapter: ioBroker.Adapter,
    url: string,
    headers: Record<string, string>,
    signal: AbortSignal,
): Promise<string> {
    const abortController = new AbortController();
    // The signal exists as long as the adapter runs, so the listener is removed after every download
    const onStop = (): void => abortController.abort(signal.reason);
    signal.addEventListener('abort', onStop);
    const timeout = adapter.setTimeout(
        () =>
            abortController.abort(
                new Error(`Request timeout after ${REQUEST_TIMEOUT_MS}ms when fetching calendar from ${maskUrl(url)}`),
            ),
        REQUEST_TIMEOUT_MS,
    );
    try {
        const response = await fetch(url, { method: 'GET', headers, signal: abortController.signal });
        if (!response.ok) {
            throw new HttpError(
                `HTTP ${response.status} (${response.statusText}) when fetching calendar from ${maskUrl(url)}`,
                response.status,
            );
        }
        return await response.text();
    } finally {
        adapter.clearTimeout(timeout);
        signal.removeEventListener('abort', onStop);
    }
}

/**
 * Get the reason of a failed request for the log.
 *
 * @param error error of the request
 */
function getErrorReason(error: unknown): string {
    if (error instanceof HttpError) {
        return error.status.toString();
    }
    if (error instanceof Error) {
        // fetch only reports "fetch failed", the reason is in the cause
        return (error.cause instanceof Error && error.cause.message) || error.message;
    }
    return String(error);
}

/**
 * Read a calendar from a URL, a file of the instance or a local file.
 *
 * If a URL cannot be read, the content of the last successful download is used.
 *
 * @param adapter adapter instance
 * @param calendar configured calendar
 * @param signal cancels the download if the adapter stops
 * @returns content of the calendar
 * @throws {Error} if the calendar cannot be read
 */
export async function loadCalendar(
    adapter: ioBroker.Adapter,
    calendar: CalendarConfig,
    signal: AbortSignal,
): Promise<LoadedCalendar> {
    // webcal:// links (e.g. Apple iCloud) are plain HTTPS downloads
    const url = normalizeCalendarUrl(calendar.url);
    if (!isRemoteUrl(url)) {
        return { content: await readCalendarFile(adapter, url), isCached: false };
    }

    const { user, pass, sslignore } = calendar;
    const label = getCalendarLabel(calendar);
    const hash = createHash('md5')
        .update(user + pass + url)
        .digest('hex');
    const cachedFilename = join(tmpdir(), `iob-${hash}.ics`);
    const headers = getHeaders(adapter, user, pass);

    let data: string;
    try {
        data = shouldIgnoreSSL(sslignore)
            ? await requestUrlInsecure(url, headers, adapter.log, signal)
            : await fetchUrl(adapter, url, headers, signal);

        if (data && !isCalendarData(data)) {
            // e.g. an HTML login page with HTTP 200: do not overwrite the cache, use the cached file instead
            throw new Error('Received content is not a calendar (BEGIN:VCALENDAR missing)');
        }
    } catch (error) {
        if (signal.aborted) {
            throw error;
        }
        // some errors of fetch contain the requested URL, e.g. if it includes credentials
        const reason = getErrorReason(error).replaceAll(url, maskUrl(url));
        adapter.log.warn(`Error reading from URL of calendar ${label}: ${reason}`);
        return { content: readCache(adapter, label, cachedFilename), isCached: true };
    }

    if (!data) {
        throw new Error('Received no data');
    }

    try {
        fs.writeFileSync(cachedFilename, data, 'utf-8');
        adapter.log.debug(`Successfully cached content for calendar ${label} as ${cachedFilename}`);
    } catch (err) {
        adapter.log.error(`Cannot write cached file: ${String(err)}`);
    }
    return { content: data, isCached: false };
}

/**
 * Read the content of the last successful download.
 *
 * @param adapter adapter instance
 * @param label name of the calendar for the log
 * @param cachedFilename path of the cached file
 */
function readCache(adapter: ioBroker.Adapter, label: string, cachedFilename: string): string {
    let content = '';
    let date: Date | undefined;
    try {
        if (fs.existsSync(cachedFilename)) {
            content = fs.readFileSync(cachedFilename, 'utf-8');
            date = fs.statSync(cachedFilename).mtime;
        }
    } catch (err) {
        adapter.log.info(`Cannot read cached file of calendar ${label}: ${String(err)}`);
    }

    if (!content) {
        throw new Error('Cannot read URL and there is no cached file');
    }
    adapter.log.info(`Use cached file of calendar ${label} from ${String(date)}`);
    return content;
}
