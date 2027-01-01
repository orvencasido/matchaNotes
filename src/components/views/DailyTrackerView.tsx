import React, { useState, useMemo, useEffect, useRef } from 'react'
import {
  Plus,
  Check,
  Pencil,
  Trash2,
  Lock,
  CalendarCheck,
  Repeat,
  Loader2,
  Database,
} from 'lucide-react'
import { useUI } from '@/hooks/useUI'
import { useDailyTracker } from '@/hooks/useDailyTracker'
import { TrackerCalendar } from '@/components/tracker/TrackerCalendar'
import { TaskFormModal } from '@/components/tracker/TaskFormModal'
import {
  formatScheduleBadge,
  formatSelectedDateHeading,
  isFutureDateKey,
  parseLocalDateKey,
  toLocalDateKey,
} from '@/lib/trackerUtils'
import type { DailyTask, DailyTaskInput } from '@/types'

export const DailyTrackerView: React.FC = () => {
  const { searchQuery, headerActionTrigger } = useUI()
  const {
    isLoading,
    error,
    needsMigration,
    getTasksForDate,
    isCompletedOnDate,
    getDaySummary,
    toggleTaskCompletion,
    createTask,
    updateTask,
    deleteTask,
  } = useDailyTracker()

  const todayKey = toLocalDateKey()
  const todayObj = parseLocalDateKey(todayKey)

  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey)
  const [viewYear, setViewYear] = useState<number>(todayObj.getFullYear())
  const [viewMonth, setViewMonth] = useState<number>(todayObj.getMonth())

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<DailyTask | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const isSelectedFuture = isFutureDateKey(selectedDateKey, todayKey)

  // Listen to Header "+" action button
  const lastTriggerRef = useRef(headerActionTrigger)
  useEffect(() => {
    if (headerActionTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = headerActionTrigger
      queueMicrotask(() => {
        // If user is previewing a future date, jump back to Today before opening modal
        if (isFutureDateKey(selectedDateKey, todayKey)) {
          setSelectedDateKey(todayKey)
          const nowObj = parseLocalDateKey(todayKey)
          setViewYear(nowObj.getFullYear())
          setViewMonth(nowObj.getMonth())
        }
        setEditingTask(null)
        setIsModalOpen(true)
      })
    }
  }, [headerActionTrigger, selectedDateKey, todayKey])

  const dayTasks = useMemo(() => {
    const scheduled = getTasksForDate(selectedDateKey)
    const q = searchQuery.trim().toLowerCase()
    if (!q) return scheduled
    return scheduled.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.notes.toLowerCase().includes(q)
    )
  }, [getTasksForDate, selectedDateKey, searchQuery])

  const daySummary = useMemo(
    () => getDaySummary(selectedDateKey),
    [getDaySummary, selectedDateKey]
  )

  const heading = useMemo(
    () => formatSelectedDateHeading(selectedDateKey, todayKey),
    [selectedDateKey, todayKey]
  )

  const handleSelectDate = (dateKey: string) => {
    setSelectedDateKey(dateKey)
    setConfirmDeleteId(null)
    const d = parseLocalDateKey(dateKey)
    if (d.getFullYear() !== viewYear || d.getMonth() !== viewMonth) {
      setViewYear(d.getFullYear())
      setViewMonth(d.getMonth())
    }
  }

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11)
      setViewYear((y) => y - 1)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0)
      setViewYear((y) => y + 1)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const handleJumpToToday = () => {
    const nowKey = toLocalDateKey()
    const nowObj = parseLocalDateKey(nowKey)
    setSelectedDateKey(nowKey)
    setViewYear(nowObj.getFullYear())
    setViewMonth(nowObj.getMonth())
    setConfirmDeleteId(null)
  }

  const handleOpenCreate = () => {
    if (isSelectedFuture) return
    setEditingTask(null)
    setIsModalOpen(true)
  }

  const handleOpenEdit = (task: DailyTask) => {
    if (isSelectedFuture) return
    setEditingTask(task)
    setIsModalOpen(true)
  }

  const handleModalSubmit = async (input: DailyTaskInput) => {
    if (editingTask) {
      await updateTask(editingTask, input, selectedDateKey)
    } else {
      await createTask(input, selectedDateKey)
    }
  }

  const handleDelete = async (task: DailyTask) => {
    if (isSelectedFuture) return
    await deleteTask(task, selectedDateKey)
    setConfirmDeleteId(null)
  }

  return (
    <div className="h-full overflow-y-auto momentum-scroll px-3 sm:px-6 py-4 sm:py-6 pb-24 lg:pb-8">
      <div className="max-w-5xl mx-auto space-y-4">
        {/* Page Intro */}
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#19221C] flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 text-[#2D4739]" />
              Daily Tracker
            </h1>
            <p className="text-xs text-[#5C6861] mt-0.5">
              Track your daily routines — deeper green means more completed.
            </p>
          </div>
          {!isSelectedFuture && (
            <button
              type="button"
              onClick={handleOpenCreate}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2D4739] hover:bg-[#23392D] text-[#FBFBF9] text-xs font-medium transition-colors shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Routine
            </button>
          )}
        </div>

        {/* Pending Supabase Migration Notice (works locally offline in the meantime) */}
        {needsMigration && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F4F3EE] border border-[#E4E3DC] text-xs text-[#5C6861]">
            <Database className="w-4 h-4 text-[#4E6E58] shrink-0 mt-0.5" />
            <div>
              <span className="font-medium text-[#19221C]">Saving locally on this device.</span>{' '}
              Run the new <code className="font-mono text-[11px] bg-[#ECEAE3] px-1 py-0.5 rounded">20261004000002_daily_tracker.sql</code> migration on Supabase to enable cloud sync across devices.
            </div>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Main 2-Column Layout: Calendar + Selected Day Checklist */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Monthly Heatmap Calendar */}
          <div className="lg:col-span-7">
            <TrackerCalendar
              year={viewYear}
              monthIndex={viewMonth}
              todayKey={todayKey}
              selectedDateKey={selectedDateKey}
              getDaySummary={getDaySummary}
              onSelectDate={handleSelectDate}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onJumpToToday={handleJumpToToday}
            />
          </div>

          {/* Selected Day Checklist Card */}
          <section
            className="lg:col-span-5 bg-[#FBFBF9] border border-[#E4E3DC] rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col"
            aria-label="Selected day routine checklist"
          >
            {/* Checklist Header */}
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base font-semibold text-[#19221C] leading-tight">
                  {heading.primary}
                </h2>
                <p className="text-xs text-[#5C6861] mt-0.5">{heading.secondary}</p>
              </div>
              {!isSelectedFuture && daySummary.total > 0 && (
                <span
                  className={`px-2.5 py-1 rounded-full text-xs font-mono font-medium shrink-0 ${
                    daySummary.percentage === 100
                      ? 'bg-[#2D4739] text-[#FBFBF9]'
                      : 'bg-[#E8EFE8] text-[#23392D]'
                  }`}
                >
                  {daySummary.completed}/{daySummary.total} · {daySummary.percentage}%
                </span>
              )}
            </div>

            {/* Progress Bar (present & past only) */}
            {!isSelectedFuture && daySummary.total > 0 && (
              <div className="w-full h-2 rounded-full bg-[#F4F3EE] overflow-hidden mb-4">
                <div
                  className="h-full rounded-full bg-[#2D4739] transition-all duration-300"
                  style={{ width: `${daySummary.percentage}%` }}
                />
              </div>
            )}

            {/* Future Date Read-Only Notice */}
            {isSelectedFuture && (
              <div className="mb-4 p-3 rounded-xl bg-[#F4F3EE] border border-dashed border-[#d6d4cb] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Lock className="w-3.5 h-3.5 text-[#5C6861] shrink-0" />
                  <span className="text-xs text-[#5C6861]">
                    Future date · Read-only preview
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleJumpToToday}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#2D4739] text-[#FBFBF9] hover:bg-[#23392D] transition-colors shrink-0 cursor-pointer"
                >
                  Go to Today
                </button>
              </div>
            )}

            {/* Task List */}
            {isLoading ? (
              <div className="py-12 flex items-center justify-center text-[#5C6861] gap-2 text-xs">
                <Loader2 className="w-4 h-4 animate-spin text-[#2D4739]" />
                Loading routines...
              </div>
            ) : dayTasks.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-xl bg-[#F4F3EE]/60 border border-dashed border-[#E4E3DC]">
                <CalendarCheck className="w-7 h-7 text-[#8A968F] mx-auto mb-2" />
                <p className="text-sm font-medium text-[#19221C]">
                  {searchQuery
                    ? 'No matching routines'
                    : isSelectedFuture
                      ? 'Nothing scheduled for this day yet'
                      : 'No routines for this day'}
                </p>
                <p className="text-xs text-[#5C6861] mt-1 max-w-[240px] mx-auto">
                  {isSelectedFuture
                    ? 'Recurring routines added on Today will automatically appear here.'
                    : 'Add an everyday routine or a task for this date to start building your green calendar.'}
                </p>
                {!isSelectedFuture && !searchQuery && (
                  <button
                    type="button"
                    onClick={handleOpenCreate}
                    className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2D4739] hover:bg-[#23392D] text-[#FBFBF9] text-xs font-medium transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add First Routine
                  </button>
                )}
              </div>
            ) : (
              <ul className="space-y-2">
                {dayTasks.map((task) => {
                  const completed = !isSelectedFuture && isCompletedOnDate(task.id, selectedDateKey)
                  const scheduleBadge = formatScheduleBadge(task)
                  const isConfirmingDelete = confirmDeleteId === task.id

                  return (
                    <li
                      key={task.id}
                      className={`group rounded-xl border p-3 transition-all ${
                        completed
                          ? 'bg-[#E8EFE8]/70 border-[#c9dbc9]'
                          : 'bg-[#F4F3EE]/65 border-[#E4E3DC] hover:border-[#d5d4cb]'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        {/* Check button */}
                        <button
                          type="button"
                          disabled={isSelectedFuture}
                          onClick={() => toggleTaskCompletion(task.id, selectedDateKey)}
                          className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-all ${
                            isSelectedFuture
                              ? 'border-[#d6d4cb] bg-[#FBFBF9] opacity-50 cursor-not-allowed'
                              : completed
                                ? 'bg-[#2D4739] border-[#2D4739] text-[#FBFBF9] cursor-pointer active:scale-90'
                                : 'bg-[#FBFBF9] border-[#c8c7be] hover:border-[#2D4739] cursor-pointer active:scale-90'
                          }`}
                          aria-label={
                            completed
                              ? `Mark "${task.title}" as incomplete`
                              : `Mark "${task.title}" as completed`
                          }
                          aria-pressed={completed}
                        >
                          {completed && <Check className="w-3.5 h-3.5 stroke-[2.75]" />}
                        </button>

                        {/* Content */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-sm font-medium leading-snug break-words ${
                                completed ? 'line-through text-[#4E6E58]' : 'text-[#19221C]'
                              }`}
                            >
                              {task.title}
                            </span>
                          </div>

                          {task.notes && (
                            <p className="text-xs text-[#5C6861] mt-0.5 break-words">
                              {task.notes}
                            </p>
                          )}

                          <div className="mt-1.5 flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#FBFBF9] border border-[#E4E3DC] text-[#5C6861]">
                              <Repeat className="w-2.5 h-2.5 text-[#4E6E58]" />
                              {scheduleBadge}
                            </span>
                          </div>
                        </div>

                        {/* Edit / Delete controls (hidden on future dates) */}
                        {!isSelectedFuture && (
                          <div className="flex items-center gap-1 shrink-0">
                            {isConfirmingDelete ? (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleDelete(task)}
                                  className="px-2 py-1 rounded-lg bg-red-600 text-white text-[11px] font-medium hover:bg-red-700 cursor-pointer"
                                >
                                  Remove
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-2 py-1 rounded-lg bg-[#ECEAE3] text-[#5C6861] text-[11px] font-medium hover:text-[#19221C] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenEdit(task)}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5C6861] hover:text-[#19221C] hover:bg-[#ECEAE3] transition-colors cursor-pointer"
                                  aria-label={`Edit "${task.title}"`}
                                  title="Edit"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(task.id)}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center text-[#5C6861] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                                  aria-label={`Delete "${task.title}"`}
                                  title="Delete"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}

            {/* Quick Add button at bottom of checklist (present & past only) */}
            {!isSelectedFuture && dayTasks.length > 0 && (
              <button
                type="button"
                onClick={handleOpenCreate}
                className="mt-3 w-full py-2.5 px-3 rounded-xl border border-dashed border-[#d5d4cb] hover:border-[#2D4739] hover:bg-[#E8EFE8]/50 text-xs font-medium text-[#5C6861] hover:text-[#23392D] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add routine or task
              </button>
            )}
          </section>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && !isSelectedFuture && (
        <TaskFormModal
          activeDateKey={selectedDateKey}
          editingTask={editingTask}
          onClose={() => {
            setIsModalOpen(false)
            setEditingTask(null)
          }}
          onSubmit={handleModalSubmit}
        />
      )}
    </div>
  )
}
