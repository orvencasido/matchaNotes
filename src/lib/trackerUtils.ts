import type { DailyTask, DaySummary } from '@/types'

export const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
export const WEEKDAY_SHORT = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const

/**
 * Formats a Date object as local YYYY-MM-DD (never UTC) to avoid timezone off-by-one bugs.
 */
export function toLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Parses a YYYY-MM-DD string into a local Date at midnight.
 */
export function parseLocalDateKey(dateKey: string): Date {
  const [y, m, d] = dateKey.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

/**
 * Shifts a YYYY-MM-DD date key by a number of days (positive or negative).
 */
export function addDaysToDateKey(dateKey: string, days: number): string {
  const d = parseLocalDateKey(dateKey)
  d.setDate(d.getDate() + days)
  return toLocalDateKey(d)
}

/**
 * Returns true if dateKey is strictly after todayKey (local).
 */
export function isFutureDateKey(dateKey: string, todayKey: string = toLocalDateKey()): boolean {
  return dateKey > todayKey
}

/**
 * Determines if a DailyTask is scheduled to appear on a given YYYY-MM-DD date.
 */
export function isTaskScheduledForDate(task: DailyTask, dateKey: string): boolean {
  if (task.excluded_dates?.includes(dateKey)) {
    return false
  }

  switch (task.schedule_type) {
    case 'single':
      return task.effective_from === dateKey
    case 'dates':
      return Array.isArray(task.specific_dates) && task.specific_dates.includes(dateKey)
    case 'daily':
      return (
        dateKey >= task.effective_from &&
        (!task.effective_until || dateKey <= task.effective_until)
      )
    case 'weekdays': {
      if (
        dateKey < task.effective_from ||
        (task.effective_until && dateKey > task.effective_until)
      ) {
        return false
      }
      const dow = parseLocalDateKey(dateKey).getDay()
      return Array.isArray(task.days_of_week) && task.days_of_week.includes(dow)
    }
    default:
      return false
  }
}

/**
 * Maps a completion percentage (0..100) to a 5-tier matcha-green intensity level (0..4).
 */
export function getCompletionLevel(percentage: number, completed: number): 0 | 1 | 2 | 3 | 4 {
  if (completed <= 0 || percentage <= 0) return 0
  if (percentage <= 25) return 1
  if (percentage <= 50) return 2
  if (percentage <= 75) return 3
  return 4
}

export function computeDaySummary(
  dateKey: string,
  tasks: DailyTask[],
  completedTaskIds: Set<string>
): DaySummary {
  const scheduled = tasks.filter((t) => isTaskScheduledForDate(t, dateKey))
  const total = scheduled.length
  const completed = scheduled.reduce(
    (acc, t) => acc + (completedTaskIds.has(t.id) ? 1 : 0),
    0
  )
  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0
  return {
    dateKey,
    total,
    completed,
    percentage,
    level: getCompletionLevel(percentage, completed),
  }
}

export interface CalendarCell {
  dateKey: string
  dayNumber: number
  inCurrentMonth: boolean
}

/**
 * Generates a Sunday-to-Saturday grid of cells for a given year & 0-indexed month.
 */
export function getMonthCalendarGrid(year: number, monthIndex: number): CalendarCell[] {
  const firstOfMonth = new Date(year, monthIndex, 1)
  const startDow = firstOfMonth.getDay() // 0 = Sun
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()

  const cells: CalendarCell[] = []

  // Leading days from previous month
  for (let i = startDow - 1; i >= 0; i--) {
    const d = new Date(year, monthIndex, -i)
    cells.push({
      dateKey: toLocalDateKey(d),
      dayNumber: d.getDate(),
      inCurrentMonth: false,
    })
  }

  // Days in current month
  for (let day = 1; day <= daysInMonth; day++) {
    const d = new Date(year, monthIndex, day)
    cells.push({
      dateKey: toLocalDateKey(d),
      dayNumber: day,
      inCurrentMonth: true,
    })
  }

  // Trailing days to complete the last week row
  const remainder = cells.length % 7
  if (remainder !== 0) {
    const needed = 7 - remainder
    for (let day = 1; day <= needed; day++) {
      const d = new Date(year, monthIndex + 1, day)
      cells.push({
        dateKey: toLocalDateKey(d),
        dayNumber: day,
        inCurrentMonth: false,
      })
    }
  }

  return cells
}

export function formatMonthYear(year: number, monthIndex: number): string {
  const d = new Date(year, monthIndex, 1)
  return d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
}

export function formatSelectedDateHeading(
  dateKey: string,
  todayKey: string = toLocalDateKey()
): { primary: string; secondary: string } {
  const d = parseLocalDateKey(dateKey)
  const full = d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })

  if (dateKey === todayKey) {
    return { primary: 'Today', secondary: full }
  }
  if (dateKey === addDaysToDateKey(todayKey, -1)) {
    return { primary: 'Yesterday', secondary: full }
  }
  if (dateKey === addDaysToDateKey(todayKey, 1)) {
    return { primary: 'Tomorrow', secondary: full }
  }

  const weekday = d.toLocaleDateString('en-US', { weekday: 'long' })
  const rest = d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return { primary: weekday, secondary: rest }
}

export function formatScheduleBadge(task: DailyTask): string {
  switch (task.schedule_type) {
    case 'daily':
      return 'Every day'
    case 'weekdays': {
      const sorted = [...(task.days_of_week || [])].sort((a, b) => a - b)
      if (sorted.length === 7) return 'Every day'
      if (sorted.length === 5 && sorted.join(',') === '1,2,3,4,5') return 'Weekdays'
      if (sorted.length === 2 && sorted.join(',') === '0,6') return 'Weekends'
      return sorted.map((d) => WEEKDAY_LABELS[d]).join(', ')
    }
    case 'dates': {
      const count = task.specific_dates?.length || 0
      return count === 1 ? '1 date' : `${count} dates`
    }
    case 'single':
      return 'One-time'
    default:
      return ''
  }
}

/**
 * Checks whether a task has any scheduled history strictly prior to activeDateKey.
 */
export function taskHasPastHistoryBefore(task: DailyTask, activeDateKey: string): boolean {
  if (task.schedule_type === 'single') {
    return task.effective_from < activeDateKey
  }
  if (task.schedule_type === 'dates') {
    return (task.specific_dates || []).some((d) => d < activeDateKey)
  }
  return task.effective_from < activeDateKey
}
