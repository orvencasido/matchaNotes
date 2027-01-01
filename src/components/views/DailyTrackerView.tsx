import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import {
  Plus,
  Check,
  Pencil,
  Trash2,
  Lock,
  Repeat,
  Loader2,
  Database,
  Folder,
  FolderCog,
  ChevronDown,
  ChevronRight,
} from 'lucide-react'
import { useUI } from '@/hooks/useUI'
import { useDailyTracker } from '@/hooks/useDailyTracker'
import { TrackerCalendar } from '@/components/tracker/TrackerCalendar'
import { TaskFormModal } from '@/components/tracker/TaskFormModal'
import { GroupManagerModal } from '@/components/tracker/GroupManagerModal'
import {
  formatScheduleBadge,
  formatSelectedDateHeading,
  isFutureDateKey,
  parseLocalDateKey,
  toLocalDateKey,
} from '@/lib/trackerUtils'
import type { DailyTask, DailyTaskInput, GroupFilterValue } from '@/types'

interface TaskGroupSection {
  key: string
  label: string
  tasks: DailyTask[]
}

export const DailyTrackerView: React.FC = () => {
  const { searchQuery, headerActionTrigger } = useUI()
  const {
    groups,
    tasks,
    isLoading,
    error,
    needsMigration,
    getTasksForDate,
    isCompletedOnDate,
    getDaySummary,
    toggleTaskCompletion,
    createGroup,
    renameGroup,
    deleteGroup,
    createTask,
    updateTask,
    deleteTask,
  } = useDailyTracker()

  const todayKey = toLocalDateKey()
  const todayObj = parseLocalDateKey(todayKey)

  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey)
  const [viewYear, setViewYear] = useState<number>(todayObj.getFullYear())
  const [viewMonth, setViewMonth] = useState<number>(todayObj.getMonth())
  const [activeGroupFilter, setActiveGroupFilter] = useState<GroupFilterValue>('all')
  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({})

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isGroupManagerOpen, setIsGroupManagerOpen] = useState(false)
  const [editingTask, setEditingTask] = useState<DailyTask | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)

  const isSelectedFuture = isFutureDateKey(selectedDateKey, todayKey)

  // Reset filter to 'all' if the currently filtered group was deleted
  const effectiveGroupFilter: GroupFilterValue = useMemo(() => {
    if (activeGroupFilter === 'all' || activeGroupFilter === 'ungrouped') {
      return activeGroupFilter
    }
    return groups.some((g) => g.id === activeGroupFilter) ? activeGroupFilter : 'all'
  }, [activeGroupFilter, groups])

  // Listen to Header "+" action button
  const lastTriggerRef = useRef(headerActionTrigger)
  useEffect(() => {
    if (headerActionTrigger > lastTriggerRef.current) {
      lastTriggerRef.current = headerActionTrigger
      queueMicrotask(() => {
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

  const hasUngroupedTasks = useMemo(
    () => tasks.some((t) => !t.group_id),
    [tasks]
  )

  const taskCountByGroup = useMemo(() => {
    const map = new Map<string, number>()
    for (const t of tasks) {
      if (!t.group_id) continue
      map.set(t.group_id, (map.get(t.group_id) ?? 0) + 1)
    }
    return map
  }, [tasks])

  const activeGroupName = useMemo(() => {
    if (effectiveGroupFilter === 'all') return null
    if (effectiveGroupFilter === 'ungrouped') return 'Ungrouped'
    return groups.find((g) => g.id === effectiveGroupFilter)?.name ?? null
  }, [effectiveGroupFilter, groups])

  const dayTasks = useMemo(() => {
    const scheduled = getTasksForDate(selectedDateKey, effectiveGroupFilter)
    const q = searchQuery.trim().toLowerCase()
    if (!q) return scheduled
    return scheduled.filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.notes.toLowerCase().includes(q)
    )
  }, [getTasksForDate, selectedDateKey, effectiveGroupFilter, searchQuery])

  // Group scheduled tasks into collapsible sections (preserving group order)
  const groupedSections = useMemo<TaskGroupSection[]>(() => {
    if (dayTasks.length === 0) return []

    // If user hasn't created any groups or is filtering to a single group, show one flat list
    if (groups.length === 0 || effectiveGroupFilter !== 'all') {
      return [{ key: '__flat__', label: '', tasks: dayTasks }]
    }

    const byGroupId = new Map<string, DailyTask[]>()
    const ungrouped: DailyTask[] = []

    for (const task of dayTasks) {
      if (task.group_id && groups.some((g) => g.id === task.group_id)) {
        const list = byGroupId.get(task.group_id) || []
        list.push(task)
        byGroupId.set(task.group_id, list)
      } else {
        ungrouped.push(task)
      }
    }

    const sections: TaskGroupSection[] = []
    for (const group of groups) {
      const list = byGroupId.get(group.id)
      if (list && list.length > 0) {
        sections.push({ key: group.id, label: group.name, tasks: list })
      }
    }
    if (ungrouped.length > 0) {
      sections.push({ key: 'ungrouped', label: 'Ungrouped', tasks: ungrouped })
    }
    return sections
  }, [dayTasks, groups, effectiveGroupFilter])

  const getFilteredDaySummary = useCallback(
    (dateKey: string) => getDaySummary(dateKey, effectiveGroupFilter),
    [getDaySummary, effectiveGroupFilter]
  )

  const daySummary = useMemo(
    () => getFilteredDaySummary(selectedDateKey),
    [getFilteredDaySummary, selectedDateKey]
  )

  const heading = useMemo(
    () => formatSelectedDateHeading(selectedDateKey, todayKey),
    [selectedDateKey, todayKey]
  )

  const toggleSectionCollapse = (key: string) => {
    setExpandedSections((prev) => ({ ...prev, [key]: !prev[key] }))
  }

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

  const renderTaskRow = (task: DailyTask) => {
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
              <p className="text-xs text-[#5C6861] mt-0.5 break-words">{task.notes}</p>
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
  }

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5">
      {/* Group Filter Pills & Manage Groups Toolbar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 min-w-0">
          <button
            type="button"
            onClick={() => setActiveGroupFilter('all')}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all shrink-0 cursor-pointer ${
              effectiveGroupFilter === 'all'
                ? 'bg-[#2D4739] text-[#FBFBF9] shadow-xs'
                : 'bg-[#F4F3EE] hover:bg-[#ECEAE3] text-[#5C6861] border border-[#E4E3DC]'
            }`}
          >
            All
          </button>

          {groups.map((group) => {
            const isActive = effectiveGroupFilter === group.id
            return (
              <button
                key={group.id}
                type="button"
                onClick={() => setActiveGroupFilter(group.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium transition-all shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-[#2D4739] text-[#FBFBF9] shadow-xs'
                    : 'bg-[#F4F3EE] hover:bg-[#ECEAE3] text-[#5C6861] border border-[#E4E3DC]'
                }`}
              >
                <Folder className="w-3 h-3" />
                {group.name}
              </button>
            )
          })}

          {groups.length > 0 && hasUngroupedTasks && (
            <button
              type="button"
              onClick={() => setActiveGroupFilter('ungrouped')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all shrink-0 cursor-pointer ${
                effectiveGroupFilter === 'ungrouped'
                  ? 'bg-[#2D4739] text-[#FBFBF9] shadow-xs'
                  : 'bg-[#F4F3EE] hover:bg-[#ECEAE3] text-[#5C6861] border border-[#E4E3DC]'
              }`}
            >
              Ungrouped
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setIsGroupManagerOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#F4F3EE] hover:bg-[#ECEAE3] border border-[#E4E3DC] text-[#19221C] text-xs font-medium transition-colors cursor-pointer shrink-0"
          title="Manage groups"
        >
          <FolderCog className="w-3.5 h-3.5 text-[#4E6E58]" />
          <span className="hidden sm:inline">Groups</span>
        </button>
      </div>

        {/* Pending Supabase Migration Notice */}
        {needsMigration && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F4F3EE] border border-[#E4E3DC] text-xs text-[#5C6861]">
            <Database className="w-4 h-4 text-[#4E6E58] shrink-0 mt-0.5" />
            <span>
              Local offline mode · Run migrations <code className="font-mono text-[11px] bg-[#ECEAE3] px-1 py-0.5 rounded">20261004000002</code> &amp; <code className="font-mono text-[11px] bg-[#ECEAE3] px-1 py-0.5 rounded">20261004000003</code> for cloud sync.
            </span>
          </div>
        )}

        {error && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        {/* Main 2-Column Layout: Tasks FIRST (Top on Mobile, Left on Desktop) -> Calendar SECOND (Bottom on Mobile, Right on Desktop) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          {/* Selected Day Checklist Card (fixed height matching calendar on desktop, internal scroll) */}
          <div className="lg:col-span-5 lg:relative">
            <section
              className="h-[380px] sm:h-[420px] lg:h-auto lg:absolute lg:inset-0 bg-[#FBFBF9] border border-[#E4E3DC] rounded-2xl p-4 sm:p-5 shadow-xs flex flex-col overflow-hidden"
              aria-label="Daily-Do checklist"
            >
              {/* Checklist Header */}
              <div className="shrink-0 flex items-start justify-between gap-2 mb-3">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-[#19221C] leading-tight">
                    {heading.primary}
                  </h2>
                  <p className="text-xs text-[#5C6861] mt-0.5 flex items-center gap-1.5 flex-wrap">
                    <span>{heading.secondary}</span>
                    {activeGroupName && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E8EFE8] text-[#23392D] text-[10px] font-medium">
                        <Folder className="w-2.5 h-2.5" />
                        {activeGroupName}
                      </span>
                    )}
                  </p>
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
                <div className="shrink-0 w-full h-2 rounded-full bg-[#F4F3EE] overflow-hidden mb-4">
                  <div
                    className="h-full rounded-full bg-[#2D4739] transition-all duration-300"
                    style={{ width: `${daySummary.percentage}%` }}
                  />
                </div>
              )}

              {/* Future Date Read-Only Notice */}
              {isSelectedFuture && (
                <div className="shrink-0 mb-4 p-2.5 px-3 rounded-xl bg-[#F4F3EE] border border-dashed border-[#d6d4cb] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Lock className="w-3.5 h-3.5 text-[#5C6861] shrink-0" />
                    <span className="text-xs text-[#5C6861]">Future · Read-only</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleJumpToToday}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-[#2D4739] text-[#FBFBF9] hover:bg-[#23392D] transition-colors shrink-0 cursor-pointer"
                  >
                    Today
                  </button>
                </div>
              )}

              {/* Scrollable Task List Area */}
              <div className="flex-1 min-h-0 overflow-y-auto momentum-scroll pr-0.5">
                {isLoading ? (
                  <div className="h-full flex items-center justify-center text-[#5C6861] gap-2 text-xs">
                    <Loader2 className="w-4 h-4 animate-spin text-[#2D4739]" />
                    Loading...
                  </div>
                ) : dayTasks.length === 0 ? (
                  <div className="h-full min-h-[160px] flex flex-col items-center justify-center px-4 text-center rounded-xl bg-[#F4F3EE]/60 border border-dashed border-[#E4E3DC]">
                    <p className="text-xs font-medium text-[#5C6861]">
                      {searchQuery
                        ? 'No matching tasks'
                        : activeGroupName
                          ? `No tasks in "${activeGroupName}"`
                          : 'No tasks for this day'}
                    </p>
                    {!isSelectedFuture && !searchQuery && (
                      <button
                        type="button"
                        onClick={handleOpenCreate}
                        className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2D4739] hover:bg-[#23392D] text-[#FBFBF9] text-xs font-medium transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Task
                      </button>
                    )}
                  </div>
                ) : groupedSections.length === 1 && groupedSections[0].key === '__flat__' ? (
                  <ul className="space-y-2">{groupedSections[0].tasks.map(renderTaskRow)}</ul>
                ) : (
                  <div className="space-y-2.5">
                    {groupedSections.map((section) => {
                      const isCollapsed = !searchQuery.trim() && !expandedSections[section.key]
                      const sectionCompleted = isSelectedFuture
                        ? 0
                        : section.tasks.reduce(
                            (acc, t) => acc + (isCompletedOnDate(t.id, selectedDateKey) ? 1 : 0),
                            0
                          )
                      const sectionDoneAll =
                        !isSelectedFuture &&
                        section.tasks.length > 0 &&
                        sectionCompleted === section.tasks.length

                      return (
                        <div
                          key={section.key}
                          className="rounded-xl border border-[#E4E3DC]/90 bg-[#FBFBF9] overflow-hidden"
                        >
                          <button
                            type="button"
                            onClick={() => toggleSectionCollapse(section.key)}
                            className="w-full px-3 py-2.5 flex items-center justify-between gap-2 bg-[#F4F3EE]/70 hover:bg-[#ECEAE3]/70 transition-colors cursor-pointer"
                            aria-expanded={!isCollapsed}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              {isCollapsed ? (
                                <ChevronRight className="w-3.5 h-3.5 text-[#5C6861] shrink-0" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-[#5C6861] shrink-0" />
                              )}
                              <Folder className="w-3.5 h-3.5 text-[#4E6E58] shrink-0" />
                              <span className="text-xs font-semibold text-[#19221C] truncate">
                                {section.label}
                              </span>
                            </div>

                            <span
                              className={`text-[10px] font-mono px-2 py-0.5 rounded-full shrink-0 ${
                                sectionDoneAll
                                  ? 'bg-[#2D4739] text-[#FBFBF9]'
                                  : 'bg-[#E8EFE8] text-[#23392D]'
                              }`}
                            >
                              {isSelectedFuture
                                ? `${section.tasks.length}`
                                : `${sectionCompleted}/${section.tasks.length}`}
                            </span>
                          </button>

                          {!isCollapsed && (
                            <ul className="p-2 space-y-2">{section.tasks.map(renderTaskRow)}</ul>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>

              {/* Quick Add button pinned at bottom of checklist (present & past only) */}
              {!isSelectedFuture && dayTasks.length > 0 && (
                <button
                  type="button"
                  onClick={handleOpenCreate}
                  className="shrink-0 mt-3 w-full py-2.5 px-3 rounded-xl border border-dashed border-[#d5d4cb] hover:border-[#2D4739] hover:bg-[#E8EFE8]/50 text-xs font-medium text-[#5C6861] hover:text-[#23392D] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add task
                </button>
              )}
            </section>
          </div>

          {/* Monthly Heatmap Calendar */}
          <div className="lg:col-span-7">
            <TrackerCalendar
              year={viewYear}
              monthIndex={viewMonth}
              todayKey={todayKey}
              selectedDateKey={selectedDateKey}
              getDaySummary={getFilteredDaySummary}
              onSelectDate={handleSelectDate}
              onPrevMonth={handlePrevMonth}
              onNextMonth={handleNextMonth}
              onJumpToToday={handleJumpToToday}
            />
          </div>
        </div>

      {/* Add / Edit Routine Modal */}
      {isModalOpen && !isSelectedFuture && (
        <TaskFormModal
          activeDateKey={selectedDateKey}
          editingTask={editingTask}
          groups={groups}
          defaultGroupId={
            effectiveGroupFilter !== 'all' && effectiveGroupFilter !== 'ungrouped'
              ? effectiveGroupFilter
              : null
          }
          onCreateGroup={createGroup}
          onClose={() => {
            setIsModalOpen(false)
            setEditingTask(null)
          }}
          onSubmit={handleModalSubmit}
        />
      )}

      {/* Manage Groups Modal */}
      {isGroupManagerOpen && (
        <GroupManagerModal
          groups={groups}
          taskCountByGroup={taskCountByGroup}
          onClose={() => setIsGroupManagerOpen(false)}
          onCreateGroup={createGroup}
          onRenameGroup={renameGroup}
          onDeleteGroup={deleteGroup}
        />
      )}
    </div>
  )
}
