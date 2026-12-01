// Which dates can still be edited.
// - this year and later: editable
// - a past year: view only
// - exception: from 1 to 7 January, December of the year that just ended can still be edited
export const VIEW_ONLY_MESSAGE = 'This year is view only.';

export function canEditDate(dateKey: string, now: Date = new Date()): boolean {
    const year = Number(dateKey.slice(0, 4));
    const month = Number(dateKey.slice(5, 7));
    if (!Number.isFinite(year) || !Number.isFinite(month)) return true;
    const currentYear = now.getFullYear();
    if (year >= currentYear) return true;
    return year === currentYear - 1 && month === 12 && now.getMonth() === 0 && now.getDate() <= 7;
}
