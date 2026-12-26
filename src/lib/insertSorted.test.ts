import assert from 'node:assert/strict';
import { insertSorted } from './insertSorted';

describe('insertSorted', () => {
    it('sorts by date and keeps the order of entries with the same date', () => {
        const entries: { _date: Date; name: string }[] = [];
        for (const [day, name] of [
            [3, 'c'],
            [1, 'a'],
            [2, 'b1'],
            [2, 'b2'],
            [4, 'd'],
        ] as const) {
            insertSorted(entries, { _date: new Date(2026, 0, day), name });
        }
        assert.deepEqual(
            entries.map(entry => entry.name),
            ['a', 'b1', 'b2', 'c', 'd'],
        );
    });
});
