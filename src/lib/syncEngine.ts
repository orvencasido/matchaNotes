import { supabase } from '@/lib/supabase'
import {
  getSyncQueue,
  removeSyncQueueItem,
  type SyncEntity,
} from '@/lib/offlineDb'
import type {
  DailyTaskGroupInsert,
  DailyTaskInsert,
  DailyTaskLogInsert,
  NoteInsert,
  VaultItemInsert,
} from '@/types'

let activeFlushPromise: Promise<boolean> | null = null

export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return true
  const msg =
    err instanceof Error
      ? err.message.toLowerCase()
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message: unknown }).message).toLowerCase()
        : ''
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('fetch') ||
    msg.includes('offline') ||
    msg.includes('load failed') ||
    msg.includes('timeout')
  )
}

/**
 * Flush pending offline mutations for a given user (optionally filtered by entity).
 * Returns true if all queued items were synced, false if any remain pending.
 */
export async function flushSyncQueue(
  userId: string,
  entity?: SyncEntity
): Promise<boolean> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return false
  }

  if (activeFlushPromise) {
    return activeFlushPromise
  }

  const run = async (): Promise<boolean> => {
    window.dispatchEvent(new CustomEvent('matcha:sync-state', { detail: { syncing: true } }))
    let allSucceeded = true

    try {
      const rawItems = await getSyncQueue(userId, entity)
      // Ensure FK-safe ordering: groups upsert -> tasks upsert -> logs -> tasks delete -> groups delete
      const items = [...rawItems].sort((a, b) => {
        const rank = (e: SyncEntity, op: string) => {
          if (e === 'daily_task_groups' && op === 'upsert') return -1
          if (e === 'daily_tasks' && op === 'upsert') return 0
          if (e === 'daily_task_logs') return 1
          if (e === 'daily_tasks' && op === 'delete') return 2
          if (e === 'daily_task_groups' && op === 'delete') return 3
          return 1
        }
        const diff = rank(a.entity, a.operation) - rank(b.entity, b.operation)
        return diff !== 0 ? diff : a.updatedAt - b.updatedAt
      })

      for (const item of items) {
        try {
          if (item.entity === 'notes') {
            if (item.operation === 'delete') {
              const { error } = await supabase
                .from('notes')
                .delete()
                .eq('id', item.recordId)
                .eq('user_id', userId)
              if (error) throw error
            } else if (item.operation === 'upsert' && item.payload) {
              const row = {
                ...item.payload,
                id: item.recordId,
                user_id: userId,
              } as NoteInsert
              const { error } = await supabase
                .from('notes')
                .upsert(row, { onConflict: 'id' })
              if (error) throw error
            }
          } else if (item.entity === 'vault_items') {
            if (item.operation === 'delete') {
              const { error } = await supabase
                .from('vault_items')
                .delete()
                .eq('id', item.recordId)
                .eq('user_id', userId)
              if (error) throw error
            } else if (item.operation === 'upsert' && item.payload) {
              const row = {
                ...item.payload,
                id: item.recordId,
                user_id: userId,
              } as VaultItemInsert
              const { error } = await supabase
                .from('vault_items')
                .upsert(row, { onConflict: 'id' })
              if (error) throw error
            }
          } else if (item.entity === 'daily_task_groups') {
            if (item.operation === 'delete') {
              const { error } = await supabase
                .from('daily_task_groups')
                .delete()
                .eq('id', item.recordId)
                .eq('user_id', userId)
              if (error) throw error
            } else if (item.operation === 'upsert' && item.payload) {
              const row = {
                ...item.payload,
                id: item.recordId,
                user_id: userId,
              } as DailyTaskGroupInsert
              const { error } = await supabase
                .from('daily_task_groups')
                .upsert(row, { onConflict: 'id' })
              if (error) throw error
            }
          } else if (item.entity === 'daily_tasks') {
            if (item.operation === 'delete') {
              const { error } = await supabase
                .from('daily_tasks')
                .delete()
                .eq('id', item.recordId)
                .eq('user_id', userId)
              if (error) throw error
            } else if (item.operation === 'upsert' && item.payload) {
              const row = {
                ...item.payload,
                id: item.recordId,
                user_id: userId,
              } as DailyTaskInsert
              const { error } = await supabase
                .from('daily_tasks')
                .upsert(row, { onConflict: 'id' })
              if (error) throw error
            }
          } else if (item.entity === 'daily_task_logs') {
            if (item.operation === 'delete') {
              const { error } = await supabase
                .from('daily_task_logs')
                .delete()
                .eq('id', item.recordId)
                .eq('user_id', userId)
              if (error) throw error
            } else if (item.operation === 'upsert' && item.payload) {
              const row = {
                ...item.payload,
                id: item.recordId,
                user_id: userId,
              } as DailyTaskLogInsert
              const { error } = await supabase
                .from('daily_task_logs')
                .upsert(row, { onConflict: 'user_id,task_id,log_date' })
              if (error) throw error
            }
          }

          await removeSyncQueueItem(item.id)
        } catch (err) {
          allSucceeded = false
          if (isNetworkError(err)) {
            // Stop flushing further items until connectivity returns
            break
          }
          console.error('Sync item failed:', item.id, err)
        }
      }
    } finally {
      window.dispatchEvent(new CustomEvent('matcha:sync-state', { detail: { syncing: false } }))
      activeFlushPromise = null
    }

    return allSucceeded
  }

  activeFlushPromise = run()
  return activeFlushPromise
}
