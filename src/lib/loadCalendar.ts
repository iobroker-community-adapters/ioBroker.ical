import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { CalendarConfig } from './adapter-config';
import { isRemoteUrl, normalizeCalendarUrl } from './calendarUtils';
import { isCalendarData } from './isCalendarData';
import { HttpError, REQUEST_TIMEOUT_MS, requestUrlInsecure } from './requestUrl';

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
        throw new Error(`File does not exist: "${fileName}"`);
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
 */
async function fetchUrl(adapter: ioBroker.Adapter, url: string, headers: Record<string, string>): Promise<string> {
    const abortController = new AbortController();
    const timeout = adapter.setTimeout(
        () =>
            abortController.abort(
                new Error(`Request timeout after ${REQUEST_TIMEOUT_MS}ms when fetching calendar from ${url}`),
            ),
        REQUEST_TIMEOUT_MS,
    );
    try {
        const response = await fetch(url, { method: 'GET', headers, signal: abortController.signal });
        if (!response.ok) {
            throw new HttpError(
                `HTTP ${response.status} (${response.statusText}) when fetching calendar from ${url}`,
                response.status,
            );
        }
        return await response.text();
    } finally {
        adapter.clearTimeout(timeout);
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
 * @returns content of the calendar
 * @throws {Error} if the calendar cannot be read
 */
export async function loadCalendar(adapter: ioBroker.Adapter, calendar: CalendarConfig): Promise<string> {
    // webcal:// links (e.g. Apple iCloud) are plain HTTPS downloads
    const url = normalizeCalendarUrl(calendar.url);
    if (!isRemoteUrl(url)) {
        return readCalendarFile(adapter, url);
    }

    const { user, pass, sslignore } = calendar;
    const hash = createHash('md5')
        .update(user + pass + url)
        .digest('hex');
    const cachedFilename = join(tmpdir(), `iob-${hash}.ics`);
    const headers = getHeaders(adapter, user, pass);

    let data: string;
    try {
        data = shouldIgnoreSSL(sslignore)
            ? await requestUrlInsecure(url, headers, adapter.log)
            : await fetchUrl(adapter, url, headers);

        if (data && !isCalendarData(data)) {
            // e.g. an HTML login page with HTTP 200: do not overwrite the cache, use the cached file instead
            throw new Error('Received content is not a calendar (BEGIN:VCALENDAR missing)');
        }
    } catch (error) {
        adapter.log.warn(`Error reading from URL "${url}": ${getErrorReason(error)}`);
        return readCache(adapter, url, cachedFilename);
    }

    if (!data) {
        throw new Error(`Error reading from URL "${url}": Received no data`);
    }

    try {
        fs.writeFileSync(cachedFilename, data, 'utf-8');
        adapter.log.debug(`Successfully cached content for calendar "${url}" as ${cachedFilename}`);
    } catch (err) {
        adapter.log.error(`Cannot write cached file: ${String(err)}`);
    }
    return data;
}

/**
 * Read the content of the last successful download.
 *
 * @param adapter adapter instance
 * @param url URL of the calendar, only for the log
 * @param cachedFilename path of the cached file
 */
function readCache(adapter: ioBroker.Adapter, url: string, cachedFilename: string): string {
    let content = '';
    let date: Date | undefined;
    try {
        if (fs.existsSync(cachedFilename)) {
            content = fs.readFileSync(cachedFilename, 'utf-8');
            date = fs.statSync(cachedFilename).mtime;
        }
    } catch (err) {
        adapter.log.info(`Cannot read cached calendar file for "${url}": ${String(err)}`);
    }

    if (!content) {
        throw new Error(`Cannot read URL: "${url}"`);
    }
    adapter.log.info(`Use cached File content for "${url}" from ${String(date)}`);
    return content;
}
