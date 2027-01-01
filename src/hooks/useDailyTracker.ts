import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from './useAuth'
import { useNetworkStatus } from './useNetworkStatus'
import {
  getCachedDailyTaskGroups,
  putCachedDailyTaskGroup,
  deleteCachedDailyTaskGroup,
  replaceCachedDailyTaskGroups,
  getCachedDailyTasks,
  putCachedDailyTask,
  deleteCachedDailyTask,
  replaceCachedDailyTasks,
  getCachedDailyTaskLogs,
  putCachedDailyTaskLog,
  replaceCachedDailyTaskLogs,
  enqueueUpsert,
  enqueueDelete,
  getSyncQueue,
} from '@/lib/offlineDb'
import { flushSyncQueue, isNetworkError } from '@/lib/syncEngine'
import {
  addDaysToDateKey,
  computeDaySummary,
  isFutureDateKey,
  isTaskScheduledForDate,
  taskHasPastHistoryBefore,
  toLocalDateKey,
} from '@/lib/trackerUtils'
import type {
  DailyTask,
  DailyTaskGroup,
  DailyTaskGroupInsert,
  DailyTaskInsert,
  DailyTaskLog,
  DailyTaskLogInsert,
  DailyTaskInput,
  DaySummary,
  GroupFilterValue,
  TrackerScheduleType,
} from '@/types'

function normalizeGroup(row: Record<string, unknown>): DailyTaskGroup {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    name: String(row.name ?? ''),
    sort_order: typeof row.sort_order === 'number' ? row.sort_order : null,
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  }
}

function normalizeTask(row: Record<string, unknown>): DailyTask {
  return {
    id: String(row.id),
    user_id: String(row.user_id),
    group_id: row.group_id ? String(row.group_id) : null,
    title: String(row.title ?? ''),
    notes: String(row.notes ?? ''),
    schedule_type: (row.schedule_type as TrackerScheduleType) || 'daily',
    days_of_week: Array.isArray(row.days_of_week) ? (row.days_of_week as number[]) : [],
    specific_dates: Array.isArray(row.specific_dates) ? (row.specific_dates as string[]) : [],
    effective_from: String(row.effective_from),
    effective_until: row.effective_until ? String(row.effective_until) : null,
    excluded_dates: Array.isArray(row.excluded_dates) ? (row.excluded_dates as string[]) : [],
    sort_order: typeof row.sort_order === 'number' ? row.sort_order : null,
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: String(row.updated_at ?? new Date().toISOString()),
  }
}

function sortGroups(items: DailyTaskGroup[]): DailyTaskGroup[] {
  return [...items].sort((a, b) => {
    const orderA = a.sort_order ?? Infinity
    const orderB = b.sort_order ?? Infinity
    if (orderA !== orderB) return orderA - orderB
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  })
}

function sortTasks(items: DailyTask[]): DailyTask[] {
  return [...items].sort((a, b) => {
    const orderA = a.sort_order ?? Infinity
    const orderB = b.sort_order ?? Infinity
    if (orderA !== orderB) return orderA - orderB
    return new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
  })
}

function matchesGroupFilter(task: DailyTask, groupFilter: GroupFilterValue): boolean {
  if (groupFilter === 'all') return true
  if (groupFilter === 'ungrouped') return !task.group_id
  return task.group_id === groupFilter
}

function isMissingTableOrColumnError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as { code?: string; message?: string }
  const code = e.code || ''
  const msg = (e.message || '').toLowerCase()
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('could not find the table') ||
    msg.includes('could not find the \'group_id\' column') ||
    msg.includes('does not exist')
  )
}

export interface UseDailyTrackerReturn {
  groups: DailyTaskGroup[]
  tasks: DailyTask[]
  logs: DailyTaskLog[]
  isLoading: boolean
  error: string | null
  needsMigration: boolean
  getTasksForDate: (dateKey: string, groupFilter?: GroupFilterValue) => DailyTask[]
  isCompletedOnDate: (taskId: string, dateKey: string) => boolean
  getDaySummary: (dateKey: string, groupFilter?: GroupFilterValue) => DaySummary
  toggleTaskCompletion: (taskId: string, dateKey: string) => Promise<boolean>
  createGroup: (name: string) => Promise<DailyTaskGroup | null>
  renameGroup: (groupId: string, name: string) => Promise<boolean>
  deleteGroup: (groupId: string) => Promise<boolean>
  createTask: (input: DailyTaskInput, activeDateKey: string) => Promise<DailyTask | null>
  updateTask: (
    task: DailyTask,
    input: DailyTaskInput,
    activeDateKey: string
  ) => Promise<boolean>
  deleteTask: (task: DailyTask, activeDateKey: string) => Promise<boolean>
  refetch: () => Promise<void>
}

export function useDailyTracker(): UseDailyTrackerReturn {
  const { user } = useAuth()
  const { isOnline } = useNetworkStatus()

  const [groups, setGroups] = useState<DailyTaskGroup[]>([])
  const [tasks, setTasks] = useState<DailyTask[]>([])
  const [logs, setLogs] = useState<DailyTaskLog[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [needsMigration, setNeedsMigration] = useState(false)

  const groupsRef = useRef<DailyTaskGroup[]>([])
  const tasksRef = useRef<DailyTask[]>([])
  const logsRef = useRef<DailyTaskLog[]>([])

  useEffect(() => {
    groupsRef.current = groups
  }, [groups])

  useEffect(() => {
    tasksRef.current = tasks
  }, [tasks])

  useEffect(() => {
    logsRef.current = logs
  }, [logs])

  // Fast lookup: dateKey -> Set<taskId> of completed tasks
  const completedByDate = useMemo(() => {
    const map = new Map<string, Set<string>>()
    for (const log of logs) {
      if (!log.completed) continue
      let set = map.get(log.log_date)
      if (!set) {
        set = new Set<string>()
        map.set(log.log_date, set)
      }
      set.add(log.task_id)
    }
    return map
  }, [logs])

  const syncAndFetch = useCallback(async () => {
    if (!user) {
      setGroups([])
      setTasks([])
      setLogs([])
      setIsLoading(false)
      return
    }

    // 1. Load local IndexedDB cache immediately (works 100% offline)
    const [cachedGroups, cachedTasks, cachedLogs] = await Promise.all([
      getCachedDailyTaskGroups(user.id),
      getCachedDailyTasks(user.id),
      getCachedDailyTaskLogs(user.id),
    ])

    if (cachedGroups.length > 0 && groupsRef.current.length === 0) {
      setGroups(sortGroups(cachedGroups))
    }
    if (cachedTasks.length > 0 && tasksRef.current.length === 0) {
      setTasks(sortTasks(cachedTasks))
    }
    if (cachedLogs.length > 0 && logsRef.current.length === 0) {
      setLogs(cachedLogs)
    }
    if (
      cachedGroups.length > 0 ||
      cachedTasks.length > 0 ||
      cachedLogs.length > 0 ||
      !isOnline
    ) {
      setIsLoading(false)
    }

    if (!isOnline) return

    try {
      setError(null)
      // 2. Push queued offline mutations in FK-safe order
      await flushSyncQueue(user.id, 'daily_task_groups')
      await flushSyncQueue(user.id, 'daily_tasks')
      await flushSyncQueue(user.id, 'daily_task_logs')

      // 3. Fetch latest cloud state
      const [groupsRes, tasksRes, logsRes] = await Promise.all([
        supabase
          .from('daily_task_groups')
          .select('*')
          .order('sort_order', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: true }),
        supabase
          .from('daily_tasks')
          .select('*')
          .order('sort_order', { ascending: true, nullsFirst: false })
          .order('created_at', { ascending: true }),
        supabase.from('daily_task_logs').select('*'),
      ])

      if (groupsRes.error) throw groupsRes.error
      if (tasksRes.error) throw tasksRes.error
      if (logsRes.error) throw logsRes.error

      setNeedsMigration(false)

      // 4. Reconcile cloud state with any still-pending local mutations
      const [remainingGroupQueue, remainingTaskQueue, remainingLogQueue] = await Promise.all([
        getSyncQueue(user.id, 'daily_task_groups'),
        getSyncQueue(user.id, 'daily_tasks'),
        getSyncQueue(user.id, 'daily_task_logs'),
      ])

      const groupMap = new Map<string, DailyTaskGroup>()
      for (const row of groupsRes.data || []) {
        const normalized = normalizeGroup(row as unknown as Record<string, unknown>)
        groupMap.set(normalized.id, normalized)
      }
      for (const qItem of remainingGroupQueue) {
        if (qItem.operation === 'delete') {
          groupMap.delete(qItem.recordId)
        } else if (qItem.operation === 'upsert') {
          const localCopy =
            cachedGroups.find((g) => g.id === qItem.recordId) ||
            groupsRef.current.find((g) => g.id === qItem.recordId)
          if (localCopy) groupMap.set(localCopy.id, localCopy)
        }
      }

      const taskMap = new Map<string, DailyTask>()
      for (const row of tasksRes.data || []) {
        const normalized = normalizeTask(row as unknown as Record<string, unknown>)
        taskMap.set(normalized.id, normalized)
      }
      for (const qItem of remainingTaskQueue) {
        if (qItem.operation === 'delete') {
          taskMap.delete(qItem.recordId)
        } else if (qItem.operation === 'upsert') {
          const localCopy =
            cachedTasks.find((t) => t.id === qItem.recordId) ||
            tasksRef.current.find((t) => t.id === qItem.recordId)
          if (localCopy) taskMap.set(localCopy.id, localCopy)
        }
      }

      const logMap = new Map<string, DailyTaskLog>()
      for (const row of logsRes.data || []) {
        logMap.set(row.id, row as DailyTaskLog)
      }
      for (const qItem of remainingLogQueue) {
        if (qItem.operation === 'delete') {
          logMap.delete(qItem.recordId)
        } else if (qItem.operation === 'upsert') {
          const localCopy =
            cachedLogs.find((l) => l.id === qItem.recordId) ||
            logsRef.current.find((l) => l.id === qItem.recordId)
          if (localCopy) logMap.set(localCopy.id, localCopy)
        }
      }

      const mergedGroups = sortGroups(Array.from(groupMap.values()))
      const mergedTasks = sortTasks(Array.from(taskMap.values()))
      const mergedLogs = Array.from(logMap.values())

      setGroups(mergedGroups)
      setTasks(mergedTasks)
      setLogs(mergedLogs)

      await Promise.all([
        replaceCachedDailyTaskGroups(user.id, mergedGroups),
        replaceCachedDailyTasks(user.id, mergedTasks),
        replaceCachedDailyTaskLogs(user.id, mergedLogs),
      ])
    } catch (err: unknown) {
      if (isMissingTableOrColumnError(err)) {
        setNeedsMigration(true)
      } else if (!isNetworkError(err)) {
        const msg = err instanceof Error ? err.message : 'Failed to sync daily tracker'
        setError(msg)
      }
    } finally {
      setIsLoading(false)
    }
  }, [user, isOnline])

  useEffect(() => {
    let active = true
    void Promise.resolve().then(() => {
      if (active) void syncAndFetch()
    })
    return () => {
      active = false
    }
  }, [syncAndFetch])

  // Auto-sync when connectivity returns
  useEffect(() => {
    const handleOnline = () => {
      void syncAndFetch()
    }
    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [syncAndFetch])

  const persistGroupUpsert = useCallback(
    async (group: DailyTaskGroup, createdOffline: boolean) => {
      if (!user) return
      await putCachedDailyTaskGroup(group)

      const payload: DailyTaskGroupInsert = {
        id: group.id,
        user_id: user.id,
        name: group.name,
        sort_order: group.sort_order,
        created_at: group.created_at,
        updated_at: group.updated_at,
      }

      if (!isOnline || needsMigration) {
        await enqueueUpsert('daily_task_groups', user.id, group.id, payload, createdOffline)
        return
      }

      try {
        const { error: upsertErr } = await supabase
          .from('daily_task_groups')
          .upsert(payload, { onConflict: 'id' })
        if (upsertErr) throw upsertErr
      } catch (err) {
        if (isMissingTableOrColumnError(err)) {
          setNeedsMigration(true)
        }
        await enqueueUpsert('daily_task_groups', user.id, group.id, payload, createdOffline)
      }
    },
    [user, isOnline, needsMigration]
  )

  const persistGroupDelete = useCallback(
    async (groupId: string) => {
      if (!user) return
      await deleteCachedDailyTaskGroup(groupId)

      if (!isOnline || needsMigration) {
        await enqueueDelete('daily_task_groups', user.id, groupId)
        return
      }

      try {
        const { error: delErr } = await supabase
          .from('daily_task_groups')
          .delete()
          .eq('id', groupId)
          .eq('user_id', user.id)
        if (delErr) throw delErr
      } catch (err) {
        if (isMissingTableOrColumnError(err)) {
          setNeedsMigration(true)
        }
        await enqueueDelete('daily_task_groups', user.id, groupId)
      }
    },
    [user, isOnline, needsMigration]
  )

  const persistTaskUpsert = useCallback(
    async (task: DailyTask, createdOffline: boolean) => {
      if (!user) return
      await putCachedDailyTask(task)

      const payload: DailyTaskInsert = {
        id: task.id,
        user_id: user.id,
        group_id: task.group_id,
        title: task.title,
        notes: task.notes,
        schedule_type: task.schedule_type,
        days_of_week: task.days_of_week,
        specific_dates: task.specific_dates,
        effective_from: task.effective_from,
        effective_until: task.effective_until,
        excluded_dates: task.excluded_dates,
        sort_order: task.sort_order,
        created_at: task.created_at,
        updated_at: task.updated_at,
      }

      if (!isOnline || needsMigration) {
        await enqueueUpsert('daily_tasks', user.id, task.id, payload, createdOffline)
        return
      }

      try {
        const { error: upsertErr } = await supabase
          .from('daily_tasks')
          .upsert(payload, { onConflict: 'id' })
        if (upsertErr) throw upsertErr
      } catch (err) {
        if (isMissingTableOrColumnError(err)) {
          setNeedsMigration(true)
        }
        await enqueueUpsert('daily_tasks', user.id, task.id, payload, createdOffline)
      }
    },
    [user, isOnline, needsMigration]
  )

  const persistTaskDelete = useCallback(
    async (taskId: string) => {
      if (!user) return
      await deleteCachedDailyTask(taskId)

      if (!isOnline || needsMigration) {
        await enqueueDelete('daily_tasks', user.id, taskId)
        return
      }

      try {
        const { error: delErr } = await supabase
          .from('daily_tasks')
          .delete()
          .eq('id', taskId)
          .eq('user_id', user.id)
        if (delErr) throw delErr
      } catch (err) {
        if (isMissingTableOrColumnError(err)) {
          setNeedsMigration(true)
        }
        await enqueueDelete('daily_tasks', user.id, taskId)
      }
    },
    [user, isOnline, needsMigration]
  )

  const persistLogUpsert = useCallback(
    async (log: DailyTaskLog, createdOffline: boolean) => {
      if (!user) return
      await putCachedDailyTaskLog(log)

      const payload: DailyTaskLogInsert = {
        id: log.id,
        user_id: user.id,
        task_id: log.task_id,
        log_date: log.log_date,
        completed: log.completed,
        created_at: log.created_at,
        updated_at: log.updated_at,
      }

      if (!isOnline || needsMigration) {
        await enqueueUpsert('daily_task_logs', user.id, log.id, payload, createdOffline)
        return
      }

      try {
        const { error: upsertErr } = await supabase
          .from('daily_task_logs')
          .upsert(payload, { onConflict: 'user_id,task_id,log_date' })
        if (upsertErr) throw upsertErr
      } catch (err) {
        if (isMissingTableOrColumnError(err)) {
          setNeedsMigration(true)
        }
        await enqueueUpsert('daily_task_logs', user.id, log.id, payload, createdOffline)
      }
    },
    [user, isOnline, needsMigration]
  )

  const getTasksForDate = useCallback(
    (dateKey: string, groupFilter: GroupFilterValue = 'all'): DailyTask[] => {
      return tasks.filter(
        (t) => isTaskScheduledForDate(t, dateKey) && matchesGroupFilter(t, groupFilter)
      )
    },
    [tasks]
  )

  const isCompletedOnDate = useCallback(
    (taskId: string, dateKey: string): boolean => {
      return completedByDate.get(dateKey)?.has(taskId) ?? false
    },
    [completedByDate]
  )

  const getDaySummary = useCallback(
    (dateKey: string, groupFilter: GroupFilterValue = 'all'): DaySummary => {
      const set = completedByDate.get(dateKey) ?? new Set<string>()
      const filteredTasks =
        groupFilter === 'all'
          ? tasks
          : tasks.filter((t) => matchesGroupFilter(t, groupFilter))
      return computeDaySummary(dateKey, filteredTasks, set)
    },
    [tasks, completedByDate]
  )

  const createGroup = useCallback(
    async (name: string): Promise<DailyTaskGroup | null> => {
      if (!user) return null
      const trimmed = name.trim()
      if (!trimmed) return null

      // Reuse existing group if same name (case-insensitive)
      const existing = groupsRef.current.find(
        (g) => g.name.toLowerCase() === trimmed.toLowerCase()
      )
      if (existing) return existing

      const now = new Date().toISOString()
      const newGroup: DailyTaskGroup = {
        id: crypto.randomUUID(),
        user_id: user.id,
        name: trimmed,
        sort_order: groupsRef.current.length,
        created_at: now,
        updated_at: now,
      }

      setGroups((prev) => sortGroups([...prev, newGroup]))
      await persistGroupUpsert(newGroup, true)
      return newGroup
    },
    [user, persistGroupUpsert]
  )

  const renameGroup = useCallback(
    async (groupId: string, name: string): Promise<boolean> => {
      if (!user) return false
      const trimmed = name.trim()
      if (!trimmed) return false

      const existing = groupsRef.current.find((g) => g.id === groupId)
      if (!existing) return false

      const updated: DailyTaskGroup = {
        ...existing,
        name: trimmed,
        updated_at: new Date().toISOString(),
      }

      setGroups((prev) => sortGroups(prev.map((g) => (g.id === groupId ? updated : g))))
      await persistGroupUpsert(updated, false)
      return true
    },
    [user, persistGroupUpsert]
  )

  const deleteGroup = useCallback(
    async (groupId: string): Promise<boolean> => {
      if (!user) return false

      // Detach group_id locally on affected tasks (Supabase ON DELETE SET NULL mirrors this)
      const affected = tasksRef.current.filter((t) => t.group_id === groupId)
      const now = new Date().toISOString()
      if (affected.length > 0) {
        const updatedTasks = tasksRef.current.map((t) =>
          t.group_id === groupId ? { ...t, group_id: null, updated_at: now } : t
        )
        setTasks(updatedTasks)
        await Promise.all(
          affected.map((t) => putCachedDailyTask({ ...t, group_id: null, updated_at: now }))
        )
      }

      setGroups((prev) => prev.filter((g) => g.id !== groupId))
      await persistGroupDelete(groupId)
      return true
    },
    [user, persistGroupDelete]
  )

  const toggleTaskCompletion = useCallback(
    async (taskId: string, dateKey: string): Promise<boolean> => {
      if (!user) return false
      if (isFutureDateKey(dateKey)) return false

      const now = new Date().toISOString()
      const existing = logsRef.current.find(
        (l) => l.task_id === taskId && l.log_date === dateKey
      )

      const nextLog: DailyTaskLog = existing
        ? {
            ...existing,
            completed: !existing.completed,
            updated_at: now,
          }
        : {
            id: crypto.randomUUID(),
            user_id: user.id,
            task_id: taskId,
            log_date: dateKey,
            completed: true,
            created_at: now,
            updated_at: now,
          }

      setLogs((prev) => {
        if (existing) {
          return prev.map((l) => (l.id === existing.id ? nextLog : l))
        }
        return [...prev, nextLog]
      })

      await persistLogUpsert(nextLog, !existing)
      return true
    },
    [user, persistLogUpsert]
  )

  const createTask = useCallback(
    async (input: DailyTaskInput, activeDateKey: string): Promise<DailyTask | null> => {
      if (!user) return null
      if (isFutureDateKey(activeDateKey)) return null

      const trimmedTitle = input.title.trim()
      if (!trimmedTitle) return null

      const now = new Date().toISOString()
      const effectiveFrom = input.effective_from || activeDateKey || toLocalDateKey()
      const specificDates =
        input.schedule_type === 'dates'
          ? Array.from(new Set(input.specific_dates || [effectiveFrom])).sort()
          : []
      const daysOfWeek =
        input.schedule_type === 'weekdays'
          ? Array.from(new Set(input.days_of_week || [])).sort((a, b) => a - b)
          : []

      const newTask: DailyTask = {
        id: crypto.randomUUID(),
        user_id: user.id,
        group_id: input.group_id ?? null,
        title: trimmedTitle,
        notes: (input.notes || '').trim(),
        schedule_type: input.schedule_type,
        days_of_week: daysOfWeek,
        specific_dates: specificDates,
        effective_from: effectiveFrom,
        effective_until: null,
        excluded_dates: [],
        sort_order: tasksRef.current.length,
        created_at: now,
        updated_at: now,
      }

      setTasks((prev) => sortTasks([...prev, newTask]))
      await persistTaskUpsert(newTask, true)
      return newTask
    },
    [user, persistTaskUpsert]
  )

  const updateTask = useCallback(
    async (
      task: DailyTask,
      input: DailyTaskInput,
      activeDateKey: string
    ): Promise<boolean> => {
      if (!user) return false
      if (isFutureDateKey(activeDateKey)) return false

      const trimmedTitle = input.title.trim()
      if (!trimmedTitle) return false

      const now = new Date().toISOString()
      const specificDates =
        input.schedule_type === 'dates'
          ? Array.from(new Set(input.specific_dates || [activeDateKey])).sort()
          : []
      const daysOfWeek =
        input.schedule_type === 'weekdays'
          ? Array.from(new Set(input.days_of_week || [])).sort((a, b) => a - b)
          : []

      if (taskHasPastHistoryBefore(task, activeDateKey)) {
        let archivedOldTask: DailyTask
        if (task.schedule_type === 'dates') {
          archivedOldTask = {
            ...task,
            specific_dates: (task.specific_dates || []).filter((d) => d < activeDateKey),
            updated_at: now,
          }
        } else {
          archivedOldTask = {
            ...task,
            effective_until: addDaysToDateKey(activeDateKey, -1),
            updated_at: now,
          }
        }

        const newVersion: DailyTask = {
          id: crypto.randomUUID(),
          user_id: user.id,
          group_id: input.group_id ?? null,
          title: trimmedTitle,
          notes: (input.notes || '').trim(),
          schedule_type: input.schedule_type,
          days_of_week: daysOfWeek,
          specific_dates:
            input.schedule_type === 'dates'
              ? specificDates.filter((d) => d >= activeDateKey)
              : [],
          effective_from: activeDateKey,
          effective_until: null,
          excluded_dates: [],
          sort_order: task.sort_order,
          created_at: now,
          updated_at: now,
        }

        const existingLogOnDay = logsRef.current.find(
          (l) => l.task_id === task.id && l.log_date === activeDateKey && l.completed
        )

        setTasks((prev) =>
          sortTasks(
            prev.map((t) => (t.id === task.id ? archivedOldTask : t)).concat(newVersion)
          )
        )

        await persistTaskUpsert(archivedOldTask, false)
        await persistTaskUpsert(newVersion, true)

        if (existingLogOnDay) {
          const carriedLog: DailyTaskLog = {
            id: crypto.randomUUID(),
            user_id: user.id,
            task_id: newVersion.id,
            log_date: activeDateKey,
            completed: true,
            created_at: now,
            updated_at: now,
          }
          setLogs((prev) => [...prev, carriedLog])
          await persistLogUpsert(carriedLog, true)
        }

        return true
      }

      const updatedTask: DailyTask = {
        ...task,
        group_id: input.group_id ?? null,
        title: trimmedTitle,
        notes: (input.notes || '').trim(),
        schedule_type: input.schedule_type,
        days_of_week: daysOfWeek,
        specific_dates: specificDates,
        effective_from:
          input.schedule_type === 'single'
            ? activeDateKey
            : input.effective_from || task.effective_from,
        updated_at: now,
      }

      setTasks((prev) => sortTasks(prev.map((t) => (t.id === task.id ? updatedTask : t))))
      await persistTaskUpsert(updatedTask, false)
      return true
    },
    [user, persistTaskUpsert, persistLogUpsert]
  )

  const deleteTask = useCallback(
    async (task: DailyTask, activeDateKey: string): Promise<boolean> => {
      if (!user) return false
      if (isFutureDateKey(activeDateKey)) return false

      const now = new Date().toISOString()

      if (taskHasPastHistoryBefore(task, activeDateKey)) {
        if (task.schedule_type === 'dates') {
          const keptPastDates = (task.specific_dates || []).filter((d) => d < activeDateKey)
          if (keptPastDates.length > 0) {
            const updated: DailyTask = {
              ...task,
              specific_dates: keptPastDates,
              updated_at: now,
            }
            setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)))
            await persistTaskUpsert(updated, false)
            return true
          }
        } else if (task.schedule_type === 'daily' || task.schedule_type === 'weekdays') {
          const updated: DailyTask = {
            ...task,
            effective_until: addDaysToDateKey(activeDateKey, -1),
            updated_at: now,
          }
          setTasks((prev) => prev.map((t) => (t.id === task.id ? updated : t)))
          await persistTaskUpsert(updated, false)
          return true
        }
      }

      setTasks((prev) => prev.filter((t) => t.id !== task.id))
      setLogs((prev) => prev.filter((l) => l.task_id !== task.id))
      await persistTaskDelete(task.id)
      return true
    },
    [user, persistTaskUpsert, persistTaskDelete]
  )

  return {
    groups,
    tasks,
    logs,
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
    refetch: syncAndFetch,
  }
}
