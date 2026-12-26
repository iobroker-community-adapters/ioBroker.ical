import assert from 'node:assert/strict';
import { getText } from './getText';

describe('getText', () => {
    it('returns texts with and without parameters', () => {
        assert.equal(getText('Office'), 'Office');
        // LOCATION;LANGUAGE=de-DE:Office, as sent by Outlook
        assert.equal(getText({ val: 'Office', params: { LANGUAGE: 'de-DE' } }), 'Office');
        assert.equal(getText(undefined), '');
    });
});
