import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import type { CalendarConfig } from './adapter-config';
import { loadCalendar, type LoadedCalendar } from './loadCalendar';

const ICS = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n';

describe('loadCalendar', () => {
    let server: Server;
    let baseUrl: string;
    let online: boolean;
    let lastHeaders: Record<string, unknown>;
    let requested: () => void;
    const warnings: string[] = [];
    const logs: string[] = [];
    const log = (text: string): unknown => logs.push(text);

    const adapter = {
        namespace: 'ical.0',
        config: { customUserAgentEnabled: true, customUserAgent: 'ical-test' },
        log: { debug: log, info: log, warn: (text: string) => log(text) && warnings.push(text), error: log },
        setTimeout,
        clearTimeout,
        fileExistsAsync: (_namespace: string, name: string) => Promise.resolve(name === 'own.ics'),
        readFileAsync: () => Promise.resolve({ file: Buffer.from(ICS) }),
    } as unknown as ioBroker.Adapter;

    const loadWithInfo = (
        url: string,
        options: Partial<CalendarConfig> = {},
        signal = new AbortController().signal,
    ): Promise<LoadedCalendar> =>
        loadCalendar(
            adapter,
            { name: 'Test', url, user: '', pass: '', sslignore: false, ...options } as CalendarConfig,
            signal,
        );
    const load = async (url: string, options?: Partial<CalendarConfig>): Promise<string> =>
        (await loadWithInfo(url, options)).content;

    before(done => {
        server = createServer((req, res) => {
            lastHeaders = req.headers;
            const path = req.url?.split('?')[0];
            if (path === '/redirect') {
                res.writeHead(302, { location: '/cal.ics' }).end();
            } else if (path === '/loop') {
                res.writeHead(302, { location: '/loop' }).end();
            } else if (path === '/ftp') {
                res.writeHead(302, { location: 'ftp://example.com/cal.ics' }).end();
            } else if (path === '/login') {
                res.end('<html>Login</html>');
            } else if (path === '/slow') {
                requested();
            } else if (path === '/cal.ics' && online) {
                res.end(ICS);
            } else {
                res.writeHead(404).end();
            }
        }).listen(0, '127.0.0.1', () => {
            baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
            done();
        });
    });

    beforeEach(() => {
        online = true;
        warnings.length = 0;
        logs.length = 0;
    });

    after(done => {
        server.closeAllConnections();
        server.close(done);
    });

    for (const sslignore of [false, true]) {
        describe(sslignore ? 'with ignored certificates' : 'with fetch', () => {
            it('sends the credentials and follows redirects', async () => {
                const url = `${baseUrl}/redirect?${randomUUID()}`;
                assert.equal(await load(url, { sslignore, user: 'user', pass: 'pass' }), ICS);
                assert.equal(lastHeaders.authorization, 'Basic dXNlcjpwYXNz');
                assert.equal(lastHeaders['user-agent'], 'ical-test');
            });

            it('uses the last download if the server fails', async () => {
                const url = `${baseUrl}/cal.ics?${randomUUID()}`;
                assert.deepEqual(await loadWithInfo(url, { sslignore }), { content: ICS, isCached: false });
                online = false;
                assert.deepEqual(await loadWithInfo(url, { sslignore }), { content: ICS, isCached: true });
                assert.deepEqual(warnings, [`Error reading from URL of calendar "Test" (${baseUrl}/***): 404`]);
            });

            it('cancels the download without a warning if the adapter stops', async () => {
                const controller = new AbortController();
                const isRequested = new Promise<void>(resolve => (requested = resolve));
                const result = assert.rejects(loadWithInfo(`${baseUrl}/slow`, { sslignore }, controller.signal));
                await isRequested;
                controller.abort(new Error('Adapter is stopping'));
                await result;
                assert.deepEqual(warnings, []);
            });

            it('rejects HTML pages, endless and invalid redirects', async () => {
                for (const path of ['login', 'loop', 'ftp']) {
                    await assert.rejects(load(`${baseUrl}/${path}?${randomUUID()}`, { sslignore }), /Cannot read URL/);
                }
                assert.equal(warnings.length, 3);
            });

            it('never writes the secret part of the URL to the log', async () => {
                const secret = randomUUID();
                await load(`${baseUrl}/redirect?${secret}`, { sslignore });
                await load(`${baseUrl}/cal.ics?${secret}`, { sslignore });
                online = false;
                await load(`${baseUrl}/cal.ics?${secret}`, { sslignore });
                for (const url of [
                    `${baseUrl}/${secret}`,
                    `${baseUrl}/loop?${secret}`,
                    `${baseUrl}/ftp?${secret}`,
                    `http://user:${secret}@127.0.0.1:1/a b/${secret}`,
                    `http://127.0.0.1:x/${secret}`,
                    `feed://127.0.0.1/${secret}`,
                    `example.com/${secret}/basic.ics`,
                ]) {
                    await assert.rejects(load(url, { sslignore }), err => !!log(String(err)));
                }
                assert.ok(logs.length >= 14);
                assert.deepEqual(
                    logs.filter(text => text.includes(secret)),
                    [],
                );
            });
        });
    }

    it('rejects line breaks in the credentials', async () => {
        await assert.rejects(load(`${baseUrl}/cal.ics`, { user: 'a\r\nb' }), /Invalid authentication credentials/);
    });

    it('reads files of the instance and reports missing files', async () => {
        assert.equal(await load('own.ics'), ICS);
        await assert.rejects(load('missing.ics'), /File does not exist/);
    });
});
