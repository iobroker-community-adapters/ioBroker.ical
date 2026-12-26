import * as http from 'node:http';
import * as https from 'node:https';

import { maskUrl } from './calendarUtils';

/** Timeout of one request */
export const REQUEST_TIMEOUT_MS = 30000;
const MAX_REDIRECTS = 10;

/** Error with the HTTP status of the answer */
export class HttpError extends Error {
    /**
     * @param message error text
     * @param status HTTP status code
     */
    constructor(
        message: string,
        public readonly status: number,
    ) {
        super(message);
    }
}

/**
 * Get the URL of a redirect and check that it is allowed.
 *
 * @param url URL that answered with a redirect
 * @param location content of the location header
 * @returns absolute URL
 */
function getRedirectUrl(url: string, location: string): string {
    const redirectUrl = new URL(location, url);
    if (!['http:', 'https:'].includes(redirectUrl.protocol)) {
        throw new Error(`Invalid redirect protocol "${redirectUrl.protocol}" for calendar "${maskUrl(url)}"`);
    }
    if (new URL(url).protocol === 'https:' && redirectUrl.protocol === 'http:') {
        throw new Error(`Refuse HTTPS to HTTP redirect while fetching calendar from ${maskUrl(url)}`);
    }
    return redirectUrl.toString();
}

/**
 * Request calendar data over HTTP(S) without verification of the TLS certificate.
 *
 * The built-in fetch cannot ignore invalid certificates, so node:https is used here.
 *
 * @param url URL to request
 * @param headers request headers
 * @param log logger of the adapter
 * @param signal cancels the request if the adapter stops
 * @param redirectsLeft how many redirects are still allowed
 * @returns response body as UTF-8 text
 */
export async function requestUrlInsecure(
    url: string,
    headers: Record<string, string>,
    log: ioBroker.Logger,
    signal: AbortSignal,
    redirectsLeft = MAX_REDIRECTS,
): Promise<string> {
    if (redirectsLeft <= 0) {
        throw new Error(`Too many redirects while fetching calendar from ${maskUrl(url)}`);
    }

    const { status, location, body } = await new Promise<{ status: number; location?: string; body: string }>(
        (resolve, reject) => {
            const requester = /^https:/i.test(url) ? https : http;
            const request = requester.request(
                url,
                { method: 'GET', headers, rejectUnauthorized: false, timeout: REQUEST_TIMEOUT_MS, signal },
                response => {
                    const chunks: Buffer[] = [];
                    response.on('data', (chunk: Buffer) => chunks.push(chunk));
                    response.on('end', () =>
                        resolve({
                            status: response.statusCode ?? 0,
                            location: response.headers.location,
                            body: Buffer.concat(chunks).toString('utf-8'),
                        }),
                    );
                    response.on('error', reject);
                },
            );

            request.on('error', reject);
            request.on('timeout', () =>
                request.destroy(
                    new Error(
                        `Request timeout after ${REQUEST_TIMEOUT_MS}ms when fetching calendar from ${maskUrl(url)}`,
                    ),
                ),
            );
            request.end();
        },
    );

    if (status >= 300 && status < 400 && location) {
        const redirectUrl = getRedirectUrl(url, location);
        log.debug(`Follow redirect for "${maskUrl(url)}" to "${maskUrl(redirectUrl)}"`);
        return requestUrlInsecure(redirectUrl, headers, log, signal, redirectsLeft - 1);
    }
    if (status < 200 || status >= 300) {
        throw new HttpError(`HTTP ${status} when fetching calendar from ${maskUrl(url)}`, status);
    }
    return body;
}
