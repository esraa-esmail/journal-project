import { useSyncExternalStore } from 'react';

// null = the current year, so a new year starts by itself.
// Kept in memory only: a reload or logout goes back to the current year.
let selectedYear: number | null = null;
const listeners = new Set<() => void>();

const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

export function setJournalYear(year: number | null) {
    selectedYear = year === new Date().getFullYear() ? null : year;
    listeners.forEach((listener) => listener());
}

export function useJournalYear() {
    const selected = useSyncExternalStore(subscribe, () => selectedYear, () => null);
    const currentYear = new Date().getFullYear(); // the user's own timezone
    const year = selected ?? currentYear;
    return { year, currentYear, isArchive: year !== currentYear };
}
