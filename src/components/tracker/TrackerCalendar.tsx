import React, { useMemo } from 'react'
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react'
import {
  WEEKDAY_LABELS,
  formatMonthYear,
  getMonthCalendarGrid,
  isFutureDateKey,
} from '@/lib/trackerUtils'
import type { DaySummary } from '@/types'

interface TrackerCalendarProps {
  year: number
  monthIndex: number
  todayKey: string
  selectedDateKey: string
  getDaySummary: (dateKey: string) => DaySummary
  onSelectDate: (dateKey: string) => void
  onPrevMonth: () => void
  onNextMonth: () => void
  onJumpToToday: () => void
}

const LEVEL_STYLES: Record<0 | 1 | 2 | 3 | 4, string> = {
  0: 'bg-[#F4F3EE]/75 text-[#19221C] hover:bg-[#ECEAE3]',
  1: 'bg-[#DCEADF] text-[#1D3526] hover:bg-[#CFE2D3]',
  2: 'bg-[#A6CDB2] text-[#162B1E] hover:bg-[#95C2A3]',
  3: 'bg-[#5E9370] text-[#FBFBF9] hover:bg-[#518462]',
  4: 'bg-[#2D4739] text-[#FBFBF9] hover:bg-[#23392D]',
}

const LEGEND_SWATCHES: Array<{ level: 0 | 1 | 2 | 3 | 4; label: string; bg: string }> = [
  { level: 0, label: '0%', bg: 'bg-[#F4F3EE] border border-[#E4E3DC]' },
  { level: 1, label: '1–25%', bg: 'bg-[#DCEADF]' },
  { level: 2, label: '26–50%', bg: 'bg-[#A6CDB2]' },
  { level: 3, label: '51–75%', bg: 'bg-[#5E9370]' },
  { level: 4, label: '76–100%', bg: 'bg-[#2D4739]' },
]

export const TrackerCalendar: React.FC<TrackerCalendarProps> = ({
  year,
  monthIndex,
  todayKey,
  selectedDateKey,
  getDaySummary,
  onSelectDate,
  onPrevMonth,
  onNextMonth,
  onJumpToToday,
}) => {
  const cells = useMemo(() => getMonthCalendarGrid(year, monthIndex), [year, monthIndex])

  const monthStats = useMemo(() => {
    let activeDays = 0
    let perfectDays = 0
    for (const cell of cells) {
      if (!cell.inCurrentMonth) continue
      if (isFutureDateKey(cell.dateKey, todayKey)) continue
      const summary = getDaySummary(cell.dateKey)
      if (summary.completed > 0) activeDays += 1
      if (summary.total > 0 && summary.completed === summary.total) perfectDays += 1
    }
    return { activeDays, perfectDays }
  }, [cells, todayKey, getDaySummary])

  const isViewingCurrentMonth = useMemo(() => {
    const [ty, tm] = todayKey.split('-').map(Number)
    return ty === year && tm - 1 === monthIndex
  }, [todayKey, year, monthIndex])

  return (
    <section
      className="bg-[#FBFBF9] border border-[#E4E3DC] rounded-2xl p-4 sm:p-5 shadow-xs"
      aria-label="Daily tracker monthly calendar"
    >
      {/* Month Header */}
      <div className="flex items-center justify-between gap-2 mb-4">
        <div className="min-w-0">
          <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[#19221C] truncate">
            {formatMonthYear(year, monthIndex)}
          </h2>
          <p className="text-[11px] text-[#5C6861] mt-0.5 flex items-center gap-1.5">
            <span>{monthStats.activeDays} active {monthStats.activeDays === 1 ? 'day' : 'days'}</span>
            {monthStats.perfectDays > 0 && (
              <>
                <span className="text-[#8A968F]">·</span>
                <span className="inline-flex items-center gap-1 text-[#2D4739] font-medium">
                  <Sparkles className="w-3 h-3" />
                  {monthStats.perfectDays} perfect
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {(!isViewingCurrentMonth || selectedDateKey !== todayKey) && (
            <button
              type="button"
              onClick={onJumpToToday}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#E8EFE8] text-[#23392D] hover:bg-[#dce7dc] transition-colors cursor-pointer"
            >
              Today
            </button>
          )}
          <button
            type="button"
            onClick={onPrevMonth}
            className="w-8 h-8 rounded-lg border border-[#E4E3DC] bg-[#F4F3EE] hover:bg-[#ECEAE3] text-[#19221C] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Previous month"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onNextMonth}
            className="w-8 h-8 rounded-lg border border-[#E4E3DC] bg-[#F4F3EE] hover:bg-[#ECEAE3] text-[#19221C] flex items-center justify-center transition-colors cursor-pointer"
            aria-label="Next month"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Weekday Column Headers */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2 mb-1.5">
        {WEEKDAY_LABELS.map((day) => (
          <div
            key={day}
            className="text-center text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[#8A968F] py-1"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Calendar Days Grid */}
      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {cells.map((cell) => {
          const isFuture = isFutureDateKey(cell.dateKey, todayKey)
          const isToday = cell.dateKey === todayKey
          const isSelected = cell.dateKey === selectedDateKey
          const summary = getDaySummary(cell.dateKey)

          const colorClass = isFuture
            ? 'bg-[#FBFBF9] border border-dashed border-[#E4E3DC] text-[#8A968F] hover:bg-[#F4F3EE]/60'
            : LEVEL_STYLES[summary.level]

          const isDarkBg = !isFuture && summary.level >= 3

          return (
            <button
              key={cell.dateKey}
              type="button"
              onClick={() => onSelectDate(cell.dateKey)}
              className={`relative aspect-square sm:aspect-[1/0.92] rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all duration-150 cursor-pointer select-none active:scale-95 ${colorClass} ${
                !cell.inCurrentMonth ? 'opacity-40' : ''
              } ${
                isSelected
                  ? 'ring-2 ring-[#19221C] ring-offset-2 ring-offset-[#FBFBF9] z-10'
                  : isToday
                    ? 'ring-2 ring-[#4E6E58] ring-offset-1 ring-offset-[#FBFBF9]'
                    : ''
              }`}
              title={
                isFuture
                  ? `${cell.dateKey} · Upcoming (${summary.total} scheduled)`
                  : `${cell.dateKey} · ${summary.completed}/${summary.total} completed (${summary.percentage}%)`
              }
              aria-label={`${cell.dateKey}, ${summary.completed} of ${summary.total} completed`}
              aria-pressed={isSelected}
            >
              <span
                className={`text-xs sm:text-sm font-semibold leading-none ${
                  isToday && !isDarkBg ? 'text-[#2D4739]' : ''
                }`}
              >
                {cell.dayNumber}
              </span>

              {/* Subtle progress indicator */}
              {!isFuture && summary.total > 0 && (
                <span
                  className={`text-[9px] font-mono leading-none hidden sm:inline ${
                    isDarkBg ? 'text-[#FBFBF9]/85' : 'text-[#5C6861]'
                  }`}
                >
                  {summary.completed}/{summary.total}
                </span>
              )}

              {/* Mobile tiny dot when tasks exist */}
              {!isFuture && summary.total > 0 && (
                <span
                  className={`sm:hidden w-1 h-1 rounded-full ${
                    summary.completed === summary.total
                      ? isDarkBg
                        ? 'bg-[#FBFBF9]'
                        : 'bg-[#2D4739]'
                      : isDarkBg
                        ? 'bg-[#FBFBF9]/60'
                        : 'bg-[#4E6E58]/50'
                  }`}
                />
              )}

              {/* Subtle today indicator dot */}
              {isToday && (
                <span
                  className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                    isDarkBg ? 'bg-[#FBFBF9]' : 'bg-[#2D4739]'
                  }`}
                />
              )}
            </button>
          )
        })}
      </div>

      {/* Heatmap Legend */}
      <div className="mt-4 pt-3 border-t border-[#E4E3DC]/70 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5C6861]">
        <span className="text-[11px] text-[#8A968F]">
          Tap a day to view checklist
        </span>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] text-[#8A968F]">Less</span>
          {LEGEND_SWATCHES.map((swatch) => (
            <span
              key={swatch.level}
              title={swatch.label}
              className={`w-3.5 h-3.5 rounded-[4px] ${swatch.bg}`}
            />
          ))}
          <span className="text-[10px] text-[#8A968F]">More</span>
        </div>
      </div>
    </section>
  )
}
