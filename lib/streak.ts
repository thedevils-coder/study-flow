import { addDays, dayKey, startOfDay } from '@/lib/dates';

/** Load this many local-calendar days of focus sessions so longest streak is not truncated. */
export const FOCUS_ACTIVITY_LOOKBACK_DAYS = 3650;

export type StreakResult = {
  current: number;
  longest: number;
};

/** A study day is a local calendar date that has at least one focus session start. */
export function activityDaysFromFocusSessions(sessions: { startedAt: string }[]) {
  const days = new Set<string>();
  for (const session of sessions) {
    const date = new Date(session.startedAt);
    if (Number.isNaN(date.getTime())) continue;
    days.add(dayKey(date));
  }
  return Array.from(days);
}

export function calculateStreak(activityDays: string[], now = new Date()): StreakResult {
  const days = new Set(activityDays.filter(Boolean));

  if (days.size === 0) {
    return { current: 0, longest: 0 };
  }

  const today = startOfDay(now);
  const todayKey = dayKey(today);
  const yesterdayKey = dayKey(addDays(today, -1));

  let current = 0;
  let cursor = today;

  if (days.has(todayKey)) {
    cursor = today;
  } else if (days.has(yesterdayKey)) {
    cursor = addDays(today, -1);
  } else {
    cursor = today;
  }

  if (days.has(dayKey(cursor))) {
    while (days.has(dayKey(cursor))) {
      current += 1;
      cursor = addDays(cursor, -1);
    }
  }

  const sorted = Array.from(days).sort();
  let longest = 0;
  let run = 0;
  let previous: string | null = null;

  for (const key of sorted) {
    if (!previous) {
      run = 1;
    } else {
      const previousDate = new Date(`${previous}T00:00:00`);
      const currentDate = new Date(`${key}T00:00:00`);
      const diff = Math.round((currentDate.getTime() - previousDate.getTime()) / 86_400_000);
      run = diff === 1 ? run + 1 : 1;
    }

    longest = Math.max(longest, run);
    previous = key;
  }

  return { current, longest };
}
