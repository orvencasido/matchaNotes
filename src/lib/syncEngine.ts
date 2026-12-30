import { supabase } from '@/lib/supabase'
import {
  getSyncQueue,
  removeSyncQueueItem,
  type SyncEntity,
} from '@/lib/offlineDb'
import type { NoteInsert, VaultItemInsert } from '@/types'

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
      const items = await getSyncQueue(userId, entity)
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
