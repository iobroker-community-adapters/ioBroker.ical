import assert from 'node:assert/strict';
import { buildFilter } from './buildFilter';

describe('buildFilter', () => {
    it('returns null without a filter', () => {
        assert.equal(buildFilter('', false), null);
        assert.equal(buildFilter(' ; ', false), null);
        assert.equal(buildFilter(undefined, true), null);
    });

    it('combines a list of words', () => {
        const filter = buildFilter('Birthday; Holiday;', false);
        assert.equal(filter?.source, '(Birthday)|(Holiday)');
        assert.equal(filter?.flags, 'g');
    });

    it('uses a regular expression with flags', () => {
        const filter = buildFilter('/^SUMMARY:test/i', 'true');
        assert.ok(filter?.test('SUMMARY:Test event'));
        assert.ok(!filter?.test('LOCATION:Test'));
    });

    it('throws if the expression is invalid', () => {
        assert.throws(() => buildFilter('(', false));
    });
});
