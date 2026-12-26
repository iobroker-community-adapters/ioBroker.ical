/**
 * Insert an entry into a list that is sorted by date.
 *
 * @param entries sorted list, will be changed
 * @param entry entry to insert, it is placed behind entries with the same date
 */
export function insertSorted<T extends { _date: Date }>(entries: T[], entry: T): void {
    const index = entries.findIndex(other => other._date > entry._date);
    if (index === -1) {
        entries.push(entry);
    } else {
        entries.splice(index, 0, entry);
    }
}
