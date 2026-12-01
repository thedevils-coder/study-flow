import { describe, expect, it } from 'vitest';

import { dayKey } from '@/lib/dates';
import { calculateStreak, activityDaysFromFocusSessions, FOCUS_ACTIVITY_LOOKBACK_DAYS } from '@/lib/streak';
import { percentChange, summarizeProgress } from '@/lib/progress';
import type { FocusSession, Task } from '@/types';

const session = (startedAt: string, seconds: number): FocusSession => ({
  id: startedAt,
  userId: 'user',
  startedAt,
  endedAt: startedAt,
  durationSeconds: seconds,
  sessionType: 'focus',
  createdAt: startedAt,
});

describe('progress', () => {
  it('calculates a current streak from consecutive days', () => {
    const now = new Date('2026-09-15T12:00:00');
    const result = calculateStreak(['2026-09-13', '2026-09-14', '2026-09-15'], now);
    expect(result.current).toBe(3);
    expect(result.longest).toBe(3);
  });

  it('does not invent a 7-day streak', () => {
    const now = new Date('2026-09-15T12:00:00');
    expect(calculateStreak(['2026-09-15'], now).current).toBe(1);
  });

  it('compares weekly study totals', () => {
    expect(percentChange(50, 40)).toBe(25);
    expect(percentChange(0, 0)).toBe(0);
  });

  it('keeps a current streak when today has no session yet but yesterday does', () => {
    const now = new Date(2026, 8, 15, 8, 0, 0);
    expect(calculateStreak(['2026-09-13', '2026-09-14'], now).current).toBe(2);
  });

  it('resets current streak after a missed local calendar day without dropping longest', () => {
    const now = new Date(2026, 8, 15, 12, 0, 0);
    const result = calculateStreak(['2026-09-10', '2026-09-11', '2026-09-12'], now);
    expect(result.current).toBe(0);
    expect(result.longest).toBe(3);
  });

  it('counts activity days with local calendar dates across midnight', () => {
    const beforeMidnight = new Date(2026, 8, 14, 23, 59, 0);
    const afterMidnight = new Date(2026, 8, 15, 0, 1, 0);
    const days = activityDaysFromFocusSessions([
      session(beforeMidnight.toISOString(), 60),
      session(afterMidnight.toISOString(), 60),
    ]);
    expect(days).toContain(dayKey(beforeMidnight));
    expect(days).toContain(dayKey(afterMidnight));
    expect(days).not.toContain(dayKey(new Date(2026, 8, 16, 0, 0, 0)));
  });

  it('loads enough focus history that longest streak is not truncated at ~1 year', () => {
    expect(FOCUS_ACTIVITY_LOOKBACK_DAYS).toBeGreaterThanOrEqual(3650);
  });

  it('summarizes daily and weekly study time from local week bounds', () => {
    const now = new Date('2026-09-15T12:00:00');
    const summary = summarizeProgress({
      now,
      sessions: [
        session('2026-09-15T08:00:00', 600),
        session('2026-09-14T22:00:00', 900),
        session('2026-09-13T08:00:00', 300),
      ],
      previousWeekSessions: [session('2026-09-07T08:00:00', 1200)],
      activityDays: ['2026-09-13', '2026-09-14', '2026-09-15'],
      tasks: [],
    });
    expect(summary.todaySeconds).toBe(600);
    expect(summary.weekSeconds).toBe(1500);
    expect(summary.previousWeekSeconds).toBe(1200);
    expect(summary.currentStreak).toBe(3);
    expect(summary.longestStreak).toBe(3);
  });

  it('summarizes real session and task data', () => {
    const now = new Date('2026-09-15T12:00:00');
    const summary = summarizeProgress({
      now,
      sessions: [
        session('2026-09-15T08:00:00', 1500),
        session('2026-09-14T08:00:00', 1500),
      ],
      previousWeekSessions: [session('2026-09-07T08:00:00', 1200)],
      activityDays: ['2026-09-14', '2026-09-15'],
      tasks: [
        {
          id: '1',
          userId: 'user',
          title: 'Read',
          completed: true,
          scheduledAt: '2026-09-15T09:00:00',
          category: 'study',
          createdAt: '2026-09-15T09:00:00',
          updatedAt: '2026-09-15T10:00:00',
        } satisfies Task,
      ],
    });

    expect(summary.todaySeconds).toBe(1500);
    expect(summary.todaySessions).toBe(1);
    expect(summary.currentStreak).toBe(2);
    expect(summary.insights.length).toBeGreaterThan(0);
  });
});
