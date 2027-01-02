import React, { useState, useMemo } from 'react'
import { createPortal } from 'react-dom'
import {
  X,
  Repeat,
  CalendarDays,
  CalendarRange,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Info,
  Folder,
  Plus,
} from 'lucide-react'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import {
  WEEKDAY_SHORT,
  addDaysToDateKey,
  formatMonthYear,
  getMonthCalendarGrid,
  parseLocalDateKey,
  taskHasPastHistoryBefore,
} from '@/lib/trackerUtils'
import type { DailyTask, DailyTaskGroup, DailyTaskInput, TrackerScheduleType } from '@/types'

interface TaskFormModalProps {
  activeDateKey: string
  editingTask: DailyTask | null
  groups: DailyTaskGroup[]
  defaultGroupId?: string | null
  onCreateGroup: (name: string) => Promise<DailyTaskGroup | null>
  onClose: () => void
  onSubmit: (input: DailyTaskInput) => Promise<void>
}

const SCHEDULE_OPTIONS: Array<{
  id: TrackerScheduleType
  label: string
  hint: string
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'daily', label: 'Every day', hint: 'Repeats daily', icon: Repeat },
  { id: 'weekdays', label: 'Weekdays', hint: 'Pick days of week', icon: CalendarDays },
  { id: 'dates', label: 'Multi-date', hint: 'Pick many dates', icon: CalendarRange },
  { id: 'single', label: 'Single day', hint: 'Just this day', icon: CalendarIcon },
]

export const TaskFormModal: React.FC<TaskFormModalProps> = ({
  activeDateKey,
  editingTask,
  groups,
  defaultGroupId = null,
  onCreateGroup,
  onClose,
  onSubmit,
}) => {
  const activeDateObj = useMemo(() => parseLocalDateKey(activeDateKey), [activeDateKey])

  const [title, setTitle] = useState(editingTask?.title ?? '')
  const [notes, setNotes] = useState(editingTask?.notes ?? '')
  const [groupId, setGroupId] = useState<string | null>(
    editingTask ? editingTask.group_id : defaultGroupId
  )
  const [isAddingGroup, setIsAddingGroup] = useState(false)
  const [newGroupName, setNewGroupName] = useState('')
  const [scheduleType, setScheduleType] = useState<TrackerScheduleType>(
    editingTask?.schedule_type ?? 'daily'
  )
  const [daysOfWeek, setDaysOfWeek] = useState<number[]>(
    editingTask?.days_of_week?.length
      ? editingTask.days_of_week
      : [1, 2, 3, 4, 5] // Mon-Fri default when switching to weekdays
  )
  const [specificDates, setSpecificDates] = useState<string[]>(
    editingTask?.specific_dates?.length ? editingTask.specific_dates : [activeDateKey]
  )
  const [pickerYear, setPickerYear] = useState(activeDateObj.getFullYear())
  const [pickerMonth, setPickerMonth] = useState(activeDateObj.getMonth())
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [validationError, setValidationError] = useState<string | null>(null)

  const pickerCells = useMemo(
    () => getMonthCalendarGrid(pickerYear, pickerMonth),
    [pickerYear, pickerMonth]
  )

  const hasPastHistory = useMemo(() => {
    if (!editingTask) return false
    return taskHasPastHistoryBefore(editingTask, activeDateKey)
  }, [editingTask, activeDateKey])

  const handleQuickCreateGroup = async () => {
    const trimmed = newGroupName.trim()
    if (!trimmed) return
    const created = await onCreateGroup(trimmed)
    if (created) {
      setGroupId(created.id)
      setNewGroupName('')
      setIsAddingGroup(false)
    }
  }

  const toggleWeekday = (dow: number) => {
    setDaysOfWeek((prev) =>
      prev.includes(dow) ? prev.filter((d) => d !== dow) : [...prev, dow].sort((a, b) => a - b)
    )
    setValidationError(null)
  }

  const toggleSpecificDate = (dateKey: string) => {
    setSpecificDates((prev) =>
      prev.includes(dateKey)
        ? prev.filter((d) => d !== dateKey)
        : [...prev, dateKey].sort()
    )
    setValidationError(null)
  }

  const selectNext7Days = () => {
    const nextWeek: string[] = []
    for (let i = 0; i < 7; i++) {
      nextWeek.push(addDaysToDateKey(activeDateKey, i))
    }
    setSpecificDates((prev) => Array.from(new Set([...prev, ...nextWeek])).sort())
    setValidationError(null)
  }

  const handlePrevPickerMonth = () => {
    if (pickerMonth === 0) {
      setPickerMonth(11)
      setPickerYear((y) => y - 1)
    } else {
      setPickerMonth((m) => m - 1)
    }
  }

  const handleNextPickerMonth = () => {
    if (pickerMonth === 11) {
      setPickerMonth(0)
      setPickerYear((y) => y + 1)
    } else {
      setPickerMonth((m) => m + 1)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = title.trim()
    if (!trimmed) {
      setValidationError('Please enter a routine or task name.')
      return
    }
    if (scheduleType === 'weekdays' && daysOfWeek.length === 0) {
      setValidationError('Please select at least one day of the week.')
      return
    }
    if (scheduleType === 'dates' && specificDates.length === 0) {
      setValidationError('Please select at least one date on the calendar.')
      return
    }

    setIsSubmitting(true)
    try {
      let resolvedGroupId = groupId
      // If user typed a new group name inline and hit submit directly, create it automatically
      if (isAddingGroup && newGroupName.trim()) {
        const created = await onCreateGroup(newGroupName.trim())
        if (created) resolvedGroupId = created.id
      }

      await onSubmit({
        title: trimmed,
        notes: notes.trim(),
        group_id: resolvedGroupId,
        schedule_type: scheduleType,
        days_of_week: scheduleType === 'weekdays' ? daysOfWeek : [],
        specific_dates: scheduleType === 'dates' ? specificDates : [],
        effective_from: activeDateKey,
      })
      onClose()
    } finally {
      setIsSubmitting(false)
    }
  }

  useLockBodyScroll(true)

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#19221C]/40 backdrop-blur-[2px] overscroll-none touch-none p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-md bg-[#FBFBF9] border border-[#E4E3DC] rounded-2xl shadow-xl overflow-hidden max-h-[82dvh] sm:max-h-[86dvh] flex flex-col">
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-[#E4E3DC]">
          <h3 id="task-modal-title" className="text-sm font-semibold text-[#19221C]">
            {editingTask ? 'Edit Task' : 'New Task'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5C6861] hover:text-[#19221C] hover:bg-[#F4F3EE] transition-colors cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form with scrollable body and pinned footer */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y momentum-scroll p-5 space-y-4">
          {hasPastHistory && (
            <div className="flex items-start gap-2 p-3 rounded-xl bg-[#E8EFE8]/70 border border-[#d2dfd2] text-[11px] text-[#23392D]">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#2D4739]" />
              <span>
                Past completed days stay untouched. Your edits will apply from{' '}
                <strong>{activeDateKey}</strong> onward.
              </span>
            </div>
          )}

          {/* Title */}
          <div>
            <label htmlFor="tracker-task-title" className="block text-xs font-medium text-[#19221C] mb-1.5">
              Routine or task name
            </label>
            <input
              id="tracker-task-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                setValidationError(null)
              }}
              placeholder="e.g., Drink 2L water, 20 min workout, Read 10 pages"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] focus:ring-1 focus:ring-[#2D4739]/30 outline-none transition-all"
            />
          </div>

          {/* Optional Note */}
          <div>
            <label htmlFor="tracker-task-notes" className="block text-xs font-medium text-[#19221C] mb-1.5">
              Short note <span className="text-[#8A968F] font-normal">(optional)</span>
            </label>
            <input
              id="tracker-task-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., Right after waking up"
              className="w-full px-3.5 py-2 text-sm bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] focus:ring-1 focus:ring-[#2D4739]/30 outline-none transition-all"
            />
          </div>

          {/* Group Selector + Inline Create */}
          <div>
            <span className="block text-xs font-medium text-[#19221C] mb-1.5">
              Group <span className="text-[#8A968F] font-normal">(optional)</span>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setGroupId(null)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  groupId === null
                    ? 'bg-[#2D4739] text-[#FBFBF9] border-[#2D4739]'
                    : 'bg-[#F4F3EE] text-[#5C6861] border-[#E4E3DC] hover:bg-[#ECEAE3]'
                }`}
              >
                Ungrouped
              </button>

              {groups.map((g) => {
                const selected = groupId === g.id
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGroupId(g.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#2D4739] text-[#FBFBF9] border-[#2D4739]'
                        : 'bg-[#F4F3EE] text-[#5C6861] border-[#E4E3DC] hover:bg-[#ECEAE3]'
                    }`}
                  >
                    <Folder className="w-3 h-3" />
                    {g.name}
                  </button>
                )
              })}

              {!isAddingGroup && (
                <button
                  type="button"
                  onClick={() => setIsAddingGroup(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-dashed border-[#c5c4bc] text-[#4E6E58] hover:border-[#2D4739] hover:bg-[#E8EFE8]/50 transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  New group
                </button>
              )}
            </div>

            {isAddingGroup && (
              <div className="mt-2 flex items-center gap-1.5">
                <input
                  type="text"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void handleQuickCreateGroup()
                    } else if (e.key === 'Escape') {
                      setIsAddingGroup(false)
                      setNewGroupName('')
                    }
                  }}
                  placeholder="e.g., Life Improvement, Daily Dev, Exercises"
                  className="flex-1 px-3 py-1.5 text-xs bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-lg border border-[#2D4739]/60 outline-none"
                />
                <button
                  type="button"
                  onClick={handleQuickCreateGroup}
                  disabled={!newGroupName.trim()}
                  className="px-2.5 py-1.5 rounded-lg bg-[#2D4739] text-[#FBFBF9] text-xs font-medium disabled:opacity-50 cursor-pointer"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingGroup(false)
                    setNewGroupName('')
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#ECEAE3] text-[#5C6861] text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          {/* Schedule Type Selector */}
          <div>
            <span className="block text-xs font-medium text-[#19221C] mb-1.5">
              Schedule
            </span>
            <div className="grid grid-cols-2 gap-2">
              {SCHEDULE_OPTIONS.map((opt) => {
                const Icon = opt.icon
                const active = scheduleType === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setScheduleType(opt.id)
                      setValidationError(null)
                    }}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-[#E8EFE8] border-[#2D4739] text-[#23392D]'
                        : 'bg-[#F4F3EE]/70 border-[#E4E3DC] text-[#5C6861] hover:bg-[#ECEAE3]/70'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#2D4739]' : 'text-[#5C6861]'}`} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-tight truncate">{opt.label}</div>
                      <div className="text-[10px] opacity-80 truncate">{opt.hint}</div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Specific Weekdays Picker */}
          {scheduleType === 'weekdays' && (
            <div className="p-3 rounded-xl bg-[#F4F3EE]/80 border border-[#E4E3DC]">
              <span className="block text-[11px] font-medium text-[#5C6861] mb-2">
                Repeat on these days
              </span>
              <div className="grid grid-cols-7 gap-1.5">
                {WEEKDAY_SHORT.map((letter, idx) => {
                  const selected = daysOfWeek.includes(idx)
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => toggleWeekday(idx)}
                      className={`h-9 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                        selected
                          ? 'bg-[#2D4739] text-[#FBFBF9] shadow-xs'
                          : 'bg-[#FBFBF9] text-[#5C6861] border border-[#E4E3DC] hover:bg-[#E8EFE8]'
                      }`}
                    >
                      {letter}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Multi-Date Mini Calendar Picker */}
          {scheduleType === 'dates' && (
            <div className="p-3 rounded-xl bg-[#F4F3EE]/80 border border-[#E4E3DC] space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#19221C]">
                  {formatMonthYear(pickerYear, pickerMonth)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={selectNext7Days}
                    className="px-2 py-1 rounded-md text-[10px] font-medium bg-[#E8EFE8] text-[#23392D] hover:bg-[#dce7dc] cursor-pointer"
                  >
                    +7 days
                  </button>
                  <button
                    type="button"
                    onClick={handlePrevPickerMonth}
                    className="w-6 h-6 rounded-md bg-[#FBFBF9] border border-[#E4E3DC] flex items-center justify-center text-[#5C6861] hover:text-[#19221C] cursor-pointer"
                    aria-label="Previous month"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextPickerMonth}
                    className="w-6 h-6 rounded-md bg-[#FBFBF9] border border-[#E4E3DC] flex items-center justify-center text-[#5C6861] hover:text-[#19221C] cursor-pointer"
                    aria-label="Next month"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEKDAY_SHORT.map((letter, idx) => (
                  <span key={idx} className="text-[10px] font-medium text-[#8A968F] py-0.5">
                    {letter}
                  </span>
                ))}
                {pickerCells.map((cell) => {
                  const isPicked = specificDates.includes(cell.dateKey)
                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => toggleSpecificDate(cell.dateKey)}
                      className={`h-8 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                        isPicked
                          ? 'bg-[#2D4739] text-[#FBFBF9] font-semibold'
                          : 'bg-[#FBFBF9] text-[#19221C] hover:bg-[#E8EFE8]'
                      } ${!cell.inCurrentMonth ? 'opacity-40' : ''}`}
                    >
                      {cell.dayNumber}
                    </button>
                  )
                })}
              </div>

              <div className="flex items-center justify-between text-[11px] text-[#5C6861] pt-1">
                <span>
                  <strong className="text-[#2D4739]">{specificDates.length}</strong>{' '}
                  {specificDates.length === 1 ? 'date' : 'dates'} selected
                </span>
                {specificDates.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSpecificDates([])}
                    className="text-[11px] text-[#5C6861] hover:text-[#19221C] underline cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
            </div>
          )}

          {validationError && (
            <p className="text-xs text-red-600 font-medium">{validationError}</p>
          )}
          </div>

          {/* Pinned Footer Actions */}
          <div className="shrink-0 flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#E4E3DC] bg-[#FBFBF9]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[#5C6861] hover:text-[#19221C] hover:bg-[#F4F3EE] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl text-xs font-medium bg-[#2D4739] hover:bg-[#23392D] text-[#FBFBF9] transition-colors shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {isSubmitting
                ? 'Saving...'
                : editingTask
                  ? 'Save Changes'
                  : 'Add Task'}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}
