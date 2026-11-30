import { useEffect, useState } from 'react';
import { todayLocal } from '../domain/dates';
import type { LocalDate } from '../domain/types';

/** Today's local date, refreshed at midnight and whenever the tab comes back. */
export function useToday(): LocalDate {
  const [today, setToday] = useState(() => todayLocal());

  useEffect(() => {
    const now = new Date();
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const timer = window.setTimeout(
      () => setToday(todayLocal()),
      nextMidnight.getTime() - now.getTime() + 1000,
    );
    const onVisible = () => {
      if (document.visibilityState === 'visible') setToday(todayLocal());
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [today]);

  return today;
}
