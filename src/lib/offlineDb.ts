import type { DailyTask, DailyTaskGroup, DailyTaskLog, Note, VaultConfig, VaultItem } from '@/types'

const DB_NAME = 'matchanotes_offline_v1'
const DB_VERSION = 3

export type SyncEntity =
  | 'notes'
  | 'vault_items'
  | 'daily_task_groups'
  | 'daily_tasks'
  | 'daily_task_logs'
export type SyncOperation = 'upsert' | 'delete'

export interface SyncQueueItem {
  id: string // `${entity}:${recordId}` for automatic mutation coalescing
  entity: SyncEntity
  recordId: string
  userId: string
  operation: SyncOperation
  payload?: Record<string, unknown>
  createdOffline?: boolean
  updatedAt: number
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise

  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)

    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('notes')) {
        const notesStore = db.createObjectStore('notes', { keyPath: 'id' })
        notesStore.createIndex('user_id', 'user_id', { unique: false })
      }
      if (!db.objectStoreNames.contains('vault_items')) {
        const vaultStore = db.createObjectStore('vault_items', { keyPath: 'id' })
        vaultStore.createIndex('user_id', 'user_id', { unique: false })
      }
      if (!db.objectStoreNames.contains('vault_config')) {
        db.createObjectStore('vault_config', { keyPath: 'user_id' })
      }
      if (!db.objectStoreNames.contains('sync_queue')) {
        const queueStore = db.createObjectStore('sync_queue', { keyPath: 'id' })
        queueStore.createIndex('userId', 'userId', { unique: false })
      }
      if (!db.objectStoreNames.contains('daily_task_groups')) {
        const groupsStore = db.createObjectStore('daily_task_groups', { keyPath: 'id' })
        groupsStore.createIndex('user_id', 'user_id', { unique: false })
      }
      if (!db.objectStoreNames.contains('daily_tasks')) {
        const tasksStore = db.createObjectStore('daily_tasks', { keyPath: 'id' })
        tasksStore.createIndex('user_id', 'user_id', { unique: false })
      }
      if (!db.objectStoreNames.contains('daily_task_logs')) {
        const logsStore = db.createObjectStore('daily_task_logs', { keyPath: 'id' })
        logsStore.createIndex('user_id', 'user_id', { unique: false })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      dbPromise = null
      reject(request.error)
    }
  })

  return dbPromise
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  executor: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(storeName, mode)
        const store = tx.objectStore(storeName)
        const req = executor(store)
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
  )
}

// ---------------------------------------------------------------------------
// Notes local cache
// ---------------------------------------------------------------------------
export async function getCachedNotes(userId: string): Promise<Note[]> {
  try {
    const db = await openDb()
    return await new Promise<Note[]>((resolve, reject) => {
      const tx = db.transaction('notes', 'readonly')
      const idx = tx.objectStore('notes').index('user_id')
      const req = idx.getAll(userId)
      req.onsuccess = () => resolve((req.result as Note[]) || [])
      req.onerror = () => reject(req.error)
    })
  } catch {
    return []
  }
}

export async function putCachedNote(note: Note): Promise<void> {
  try {
    await runTx('notes', 'readwrite', (store) => store.put(note))
  } catch {
    // Ignore IndexedDB quota/availability errors
  }
}

export async function deleteCachedNote(id: string): Promise<void> {
  try {
    await runTx('notes', 'readwrite', (store) => store.delete(id))
  } catch {
    // Ignore
  }
}

export async function replaceCachedNotes(
  userId: string,
  notes: Note[]
): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('notes', 'readwrite')
      const store = tx.objectStore('notes')
      const idx = store.index('user_id')
      const keysReq = idx.getAllKeys(userId)

      keysReq.onsuccess = () => {
        for (const key of keysReq.result) {
          store.delete(key)
        }
        for (const note of notes) {
          store.put(note)
        }
      }

      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Ignore
  }
}

// ---------------------------------------------------------------------------
// Vault local cache
// ---------------------------------------------------------------------------
export async function getCachedVaultConfig(
  userId: string
): Promise<VaultConfig | null> {
  try {
    const res = await runTx<VaultConfig | undefined>(
      'vault_config',
      'readonly',
      (store) => store.get(userId)
    )
    return res || null
  } catch {
    return null
  }
}

export async function putCachedVaultConfig(config: VaultConfig): Promise<void> {
  try {
    await runTx('vault_config', 'readwrite', (store) => store.put(config))
  } catch {
    // Ignore
  }
}

export async function getCachedVaultItems(userId: string): Promise<VaultItem[]> {
  try {
    const db = await openDb()
    return await new Promise<VaultItem[]>((resolve, reject) => {
      const tx = db.transaction('vault_items', 'readonly')
      const idx = tx.objectStore('vault_items').index('user_id')
      const req = idx.getAll(userId)
      req.onsuccess = () => resolve((req.result as VaultItem[]) || [])
      req.onerror = () => reject(req.error)
    })
  } catch {
    return []
  }
}

export async function putCachedVaultItem(item: VaultItem): Promise<void> {
  try {
    await runTx('vault_items', 'readwrite', (store) => store.put(item))
  } catch {
    // Ignore
  }
}

export async function deleteCachedVaultItem(id: string): Promise<void> {
  try {
    await runTx('vault_items', 'readwrite', (store) => store.delete(id))
  } catch {
    // Ignore
  }
}

export async function replaceCachedVaultItems(
  userId: string,
  items: VaultItem[]
): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('vault_items', 'readwrite')
      const store = tx.objectStore('vault_items')
      const idx = store.index('user_id')
      const keysReq = idx.getAllKeys(userId)

      keysReq.onsuccess = () => {
        for (const key of keysReq.result) {
          store.delete(key)
        }
        for (const item of items) {
          store.put(item)
        }
      }

      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Ignore
  }
}

// ---------------------------------------------------------------------------
// Daily Tracker local cache (groups, tasks & completion logs)
// ---------------------------------------------------------------------------
export async function getCachedDailyTaskGroups(userId: string): Promise<DailyTaskGroup[]> {
  try {
    const db = await openDb()
    return await new Promise<DailyTaskGroup[]>((resolve, reject) => {
      const tx = db.transaction('daily_task_groups', 'readonly')
      const idx = tx.objectStore('daily_task_groups').index('user_id')
      const req = idx.getAll(userId)
      req.onsuccess = () => resolve((req.result as DailyTaskGroup[]) || [])
      req.onerror = () => reject(req.error)
    })
  } catch {
    return []
  }
}

export async function putCachedDailyTaskGroup(group: DailyTaskGroup): Promise<void> {
  try {
    await runTx('daily_task_groups', 'readwrite', (store) => store.put(group))
  } catch {
    // Ignore cache write errors
  }
}

export async function deleteCachedDailyTaskGroup(id: string): Promise<void> {
  try {
    await runTx('daily_task_groups', 'readwrite', (store) => store.delete(id))
  } catch {
    // Ignore cache delete errors
  }
}

export async function replaceCachedDailyTaskGroups(
  userId: string,
  groups: DailyTaskGroup[]
): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('daily_task_groups', 'readwrite')
      const store = tx.objectStore('daily_task_groups')
      const idx = store.index('user_id')
      const keysReq = idx.getAllKeys(userId)

      keysReq.onsuccess = () => {
        for (const key of keysReq.result) {
          store.delete(key)
        }
        for (const group of groups) {
          store.put(group)
        }
      }

      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Ignore
  }
}

export async function getCachedDailyTasks(userId: string): Promise<DailyTask[]> {
  try {
    const db = await openDb()
    return await new Promise<DailyTask[]>((resolve, reject) => {
      const tx = db.transaction('daily_tasks', 'readonly')
      const idx = tx.objectStore('daily_tasks').index('user_id')
      const req = idx.getAll(userId)
      req.onsuccess = () => resolve((req.result as DailyTask[]) || [])
      req.onerror = () => reject(req.error)
    })
  } catch {
    return []
  }
}

export async function putCachedDailyTask(task: DailyTask): Promise<void> {
  try {
    await runTx('daily_tasks', 'readwrite', (store) => store.put(task))
  } catch {
    // Ignore cache write errors
  }
}

export async function deleteCachedDailyTask(id: string): Promise<void> {
  try {
    await runTx('daily_tasks', 'readwrite', (store) => store.delete(id))
  } catch {
    // Ignore cache delete errors
  }
}

export async function replaceCachedDailyTasks(userId: string, tasks: DailyTask[]): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('daily_tasks', 'readwrite')
      const store = tx.objectStore('daily_tasks')
      const idx = store.index('user_id')
      const keysReq = idx.getAllKeys(userId)

      keysReq.onsuccess = () => {
        for (const key of keysReq.result) {
          store.delete(key)
        }
        for (const task of tasks) {
          store.put(task)
        }
      }

      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Ignore
  }
}

export async function getCachedDailyTaskLogs(userId: string): Promise<DailyTaskLog[]> {
  try {
    const db = await openDb()
    return await new Promise<DailyTaskLog[]>((resolve, reject) => {
      const tx = db.transaction('daily_task_logs', 'readonly')
      const idx = tx.objectStore('daily_task_logs').index('user_id')
      const req = idx.getAll(userId)
      req.onsuccess = () => resolve((req.result as DailyTaskLog[]) || [])
      req.onerror = () => reject(req.error)
    })
  } catch {
    return []
  }
}

export async function putCachedDailyTaskLog(log: DailyTaskLog): Promise<void> {
  try {
    await runTx('daily_task_logs', 'readwrite', (store) => store.put(log))
  } catch {
    // Ignore
  }
}

export async function deleteCachedDailyTaskLog(id: string): Promise<void> {
  try {
    await runTx('daily_task_logs', 'readwrite', (store) => store.delete(id))
  } catch {
    // Ignore
  }
}

export async function replaceCachedDailyTaskLogs(
  userId: string,
  logs: DailyTaskLog[]
): Promise<void> {
  try {
    const db = await openDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('daily_task_logs', 'readwrite')
      const store = tx.objectStore('daily_task_logs')
      const idx = store.index('user_id')
      const keysReq = idx.getAllKeys(userId)

      keysReq.onsuccess = () => {
        for (const key of keysReq.result) {
          store.delete(key)
        }
        for (const log of logs) {
          store.put(log)
        }
      }

      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // Ignore
  }
}

// ---------------------------------------------------------------------------
// Sync Queue (coalesced per entity:recordId)
// ---------------------------------------------------------------------------
export async function getSyncQueue(
  userId: string,
  entity?: SyncEntity
): Promise<SyncQueueItem[]> {
  try {
    const db = await openDb()
    const items = await new Promise<SyncQueueItem[]>((resolve, reject) => {
      const tx = db.transaction('sync_queue', 'readonly')
      const idx = tx.objectStore('sync_queue').index('userId')
      const req = idx.getAll(userId)
      req.onsuccess = () => resolve((req.result as SyncQueueItem[]) || [])
      req.onerror = () => reject(req.error)
    })

    const filtered = entity ? items.filter((i) => i.entity === entity) : items
    return filtered.sort((a, b) => a.updatedAt - b.updatedAt)
  } catch {
    return []
  }
}

export async function enqueueUpsert(
  entity: SyncEntity,
  userId: string,
  recordId: string,
  payload: Record<string, unknown>,
  createdOffline = false
): Promise<void> {
  try {
    const id = `${entity}:${recordId}`
    const existing = await runTx<SyncQueueItem | undefined>(
      'sync_queue',
      'readonly',
      (store) => store.get(id)
    )

    const mergedPayload =
      existing && existing.operation === 'upsert' && existing.payload
        ? { ...existing.payload, ...payload }
        : payload

    const nextItem: SyncQueueItem = {
      id,
      entity,
      recordId,
      userId,
      operation: 'upsert',
      payload: mergedPayload,
      createdOffline: Boolean(existing?.createdOffline || createdOffline),
      updatedAt: Date.now(),
    }

    await runTx('sync_queue', 'readwrite', (store) => store.put(nextItem))
    window.dispatchEvent(new CustomEvent('matcha:sync-queue-changed'))
  } catch {
    // Ignore
  }
}

export async function enqueueDelete(
  entity: SyncEntity,
  userId: string,
  recordId: string
): Promise<void> {
  try {
    const id = `${entity}:${recordId}`
    const existing = await runTx<SyncQueueItem | undefined>(
      'sync_queue',
      'readonly',
      (store) => store.get(id)
    )

    // If the record was created offline and never synced to Supabase,
    // simply remove it from the queue instead of sending a delete request.
    if (existing?.createdOffline) {
      await runTx('sync_queue', 'readwrite', (store) => store.delete(id))
      window.dispatchEvent(new CustomEvent('matcha:sync-queue-changed'))
      return
    }

    const nextItem: SyncQueueItem = {
      id,
      entity,
      recordId,
      userId,
      operation: 'delete',
      updatedAt: Date.now(),
    }

    await runTx('sync_queue', 'readwrite', (store) => store.put(nextItem))
    window.dispatchEvent(new CustomEvent('matcha:sync-queue-changed'))
  } catch {
    // Ignore
  }
}

export async function removeSyncQueueItem(id: string): Promise<void> {
  try {
    await runTx('sync_queue', 'readwrite', (store) => store.delete(id))
    window.dispatchEvent(new CustomEvent('matcha:sync-queue-changed'))
  } catch {
    // Ignore
  }
}

export async function getPendingSyncCount(userId: string): Promise<number> {
  const queue = await getSyncQueue(userId)
  return queue.length
}
