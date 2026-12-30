import React, { useState, useEffect, useRef, useCallback } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/hooks/useAuth'
import { useNetworkStatus } from '@/hooks/useNetworkStatus'
import {
  generateSalt,
  deriveMasterKey,
  generateVerifierHash,
  encryptVaultPayload,
  decryptVaultPayload,
} from '@/lib/crypto'
import {
  getCachedVaultConfig,
  putCachedVaultConfig,
  getCachedVaultItems,
  putCachedVaultItem,
  deleteCachedVaultItem,
  replaceCachedVaultItems,
  enqueueUpsert,
  enqueueDelete,
  getSyncQueue,
} from '@/lib/offlineDb'
import { flushSyncQueue, isNetworkError } from '@/lib/syncEngine'
import type {
  DecryptedVaultItem,
  DecryptedVaultPayload,
  VaultCategory,
  VaultItem,
  CreateVaultItemInput,
  UpdateVaultItemInput,
} from '@/types'
import { VaultContext } from './vault-context-def'

const IDLE_LOCK_MS = 3 * 60 * 1000 // 3 minutes

export const VaultProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { user } = useAuth()
  const { isOnline } = useNetworkStatus()

  // In-memory master key: NEVER written to localStorage/sessionStorage/IndexedDB
  const masterKeyRef = useRef<CryptoKey | null>(null)
  const vaultConfigRef = useRef<{ salt: string; verifier_hash: string } | null>(
    null
  )
  const idleTimerRef = useRef<number | null>(null)
  const lastActivityRef = useRef<number>(0)

  const [isConfigured, setIsConfigured] = useState<boolean | null>(null)
  const [isLocked, setIsLocked] = useState<boolean>(true)
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [isActionLoading, setIsActionLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [items, setItems] = useState<DecryptedVaultItem[]>([])

  const clearError = useCallback(() => {
    setError(null)
  }, [])

  const sortVaultItems = (list: DecryptedVaultItem[]): DecryptedVaultItem[] => {
    return [...list].sort((a, b) => {
      const orderA = a.sort_order ?? Infinity
      const orderB = b.sort_order ?? Infinity
      if (orderA !== orderB) {
        return orderA - orderB
      }
      const dateA = new Date(a.updatedAt).getTime()
      const dateB = new Date(b.updatedAt).getTime()
      return dateB - dateA
    })
  }

  // Lock the vault, wiping the master key and decrypted items from memory
  const lockVault = useCallback(() => {
    masterKeyRef.current = null
    setItems([])
    setIsLocked(true)
    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current)
      idleTimerRef.current = null
    }
  }, [])

  // Check if vault_config exists for current user (with offline cache fallback)
  const checkVaultConfig = useCallback(async () => {
    if (!user) {
      setIsConfigured(null)
      lockVault()
      return
    }

    try {
      setIsLoading(true)
      const cachedCfg = await getCachedVaultConfig(user.id)
      if (cachedCfg) {
        vaultConfigRef.current = {
          salt: cachedCfg.salt,
          verifier_hash: cachedCfg.verifier_hash,
        }
        setIsConfigured(true)
      }

      if (!isOnline) {
        if (!cachedCfg) setIsConfigured(false)
        return
      }

      const { data, error: fetchErr } = await supabase
        .from('vault_config')
        .select('user_id, salt, verifier_hash, created_at')
        .eq('user_id', user.id)
        .maybeSingle()

      if (fetchErr) {
        if (!cachedCfg) setIsConfigured(false)
      } else if (data) {
        vaultConfigRef.current = {
          salt: data.salt,
          verifier_hash: data.verifier_hash,
        }
        await putCachedVaultConfig(data)
        setIsConfigured(true)
      } else if (!cachedCfg) {
        vaultConfigRef.current = null
        setIsConfigured(false)
      }
    } catch {
      const cachedCfg = await getCachedVaultConfig(user.id)
      setIsConfigured(Boolean(cachedCfg))
    } finally {
      setIsLoading(false)
    }
  }, [user, isOnline, lockVault])

  useEffect(() => {
    let cancelled = false
    Promise.resolve().then(() => {
      if (!cancelled) {
        void checkVaultConfig()
      }
    })
    return () => {
      cancelled = true
    }
  }, [checkVaultConfig])

  // Setup PIN for first-time user
  const setupPin = useCallback(
    async (pin: string): Promise<boolean> => {
      if (!user) {
        setError('No active user session')
        return false
      }
      if (pin.length !== 6 || !/^\d{6}$/.test(pin)) {
        setError('PIN must be 6 digits')
        return false
      }
      if (!isOnline) {
        setError('Connect to the internet once to set up your Vault PIN')
        return false
      }

      try {
        setIsLoading(true)
        setError(null)

        const salt = generateSalt()
        const verifierHash = await generateVerifierHash(pin, salt)
        const now = new Date().toISOString()

        const { error: upsertErr } = await supabase.from('vault_config').upsert({
          user_id: user.id,
          salt,
          verifier_hash: verifierHash,
        })

        if (upsertErr) throw upsertErr

        vaultConfigRef.current = { salt, verifier_hash: verifierHash }
        await putCachedVaultConfig({
          user_id: user.id,
          salt,
          verifier_hash: verifierHash,
          created_at: now,
        })

        const key = await deriveMasterKey(pin, salt)
        masterKeyRef.current = key

        setIsConfigured(true)
        setIsLocked(false)
        setItems([])
        return true
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : 'Failed to configure vault'
        )
        return false
      } finally {
        setIsLoading(false)
      }
    },
    [user, isOnline]
  )

  const decryptRows = async (
    rows: VaultItem[],
    key: CryptoKey
  ): Promise<DecryptedVaultItem[]> => {
    const decrypted: DecryptedVaultItem[] = []
    for (const row of rows) {
      try {
        const payload = await decryptVaultPayload<DecryptedVaultPayload>(
          row.encrypted_payload,
          row.iv,
          key
        )
        decrypted.push({
          id: row.id,
          userId: row.user_id,
          title: row.title,
          category: (row.category || 'Account') as VaultCategory,
          payload,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          sort_order: row.sort_order,
        })
      } catch {
        decrypted.push({
          id: row.id,
          userId: row.user_id,
          title: row.title,
          category: (row.category || 'Account') as VaultCategory,
          payload: { notes: '[Decryption error]' },
          createdAt: row.created_at,
          updatedAt: row.updated_at,
          sort_order: row.sort_order,
        })
      }
    }
    return sortVaultItems(decrypted)
  }

  // Decrypt items helper (offline-first with cloud sync)
  const decryptAllItems = useCallback(
    async (key: CryptoKey): Promise<DecryptedVaultItem[]> => {
      if (!user) return []

      const cachedRows = await getCachedVaultItems(user.id)

      if (!isOnline) {
        return decryptRows(cachedRows, key)
      }

      try {
        await flushSyncQueue(user.id, 'vault_items')

        const { data, error: fetchErr } = await supabase
          .from('vault_items')
          .select('*')
          .eq('user_id', user.id)
          .order('sort_order', { ascending: true, nullsFirst: false })
          .order('updated_at', { ascending: false })

        if (fetchErr || !data) {
          return decryptRows(cachedRows, key)
        }

        const remainingQueue = await getSyncQueue(user.id, 'vault_items')
        const rowMap = new Map<string, VaultItem>()
        for (const r of data) rowMap.set(r.id, r)
        for (const qItem of remainingQueue) {
          if (qItem.operation === 'delete') {
            rowMap.delete(qItem.recordId)
          } else if (qItem.operation === 'upsert') {
            const localRow = cachedRows.find((r) => r.id === qItem.recordId)
            if (localRow) rowMap.set(qItem.recordId, localRow)
          }
        }

        const mergedRows = Array.from(rowMap.values())
        await replaceCachedVaultItems(user.id, mergedRows)
        return decryptRows(mergedRows, key)
      } catch {
        return decryptRows(cachedRows, key)
      }
    },
    [user, isOnline]
  )

  // Flush queued vault mutations when reconnecting online
  useEffect(() => {
    if (!user || !isOnline) return
    flushSyncQueue(user.id, 'vault_items').then(() => {
      if (masterKeyRef.current && !isLocked) {
        decryptAllItems(masterKeyRef.current).then(setItems)
      }
    })
  }, [user, isOnline, isLocked, decryptAllItems])

  // Unlock Vault with entered 6-digit PIN (works offline using cached salt/verifier)
  const unlockVault = useCallback(
    async (pin: string): Promise<boolean> => {
      if (!user) {
        setError('No active user session')
        return false
      }
      if (pin.length !== 6 || !/^\d{6}$/.test(pin)) {
        setError('PIN must be 6 digits')
        return false
      }

      try {
        setIsLoading(true)
        setError(null)

        let config = vaultConfigRef.current
        if (!config) {
          const cached = await getCachedVaultConfig(user.id)
          if (cached) {
            config = { salt: cached.salt, verifier_hash: cached.verifier_hash }
            vaultConfigRef.current = config
          } else if (isOnline) {
            const { data, error: cfgErr } = await supabase
              .from('vault_config')
              .select('user_id, salt, verifier_hash, created_at')
              .eq('user_id', user.id)
              .single()

            if (cfgErr || !data) {
              setError('Vault not configured')
              setIsConfigured(false)
              return false
            }
            config = { salt: data.salt, verifier_hash: data.verifier_hash }
            vaultConfigRef.current = config
            await putCachedVaultConfig(data)
          } else {
            setError('Unlock online once to cache vault on this device')
            return false
          }
        }

        const candidateHash = await generateVerifierHash(pin, config.salt)
        if (candidateHash !== config.verifier_hash) {
          setError('Incorrect PIN')
          return false
        }

        const masterKey = await deriveMasterKey(pin, config.salt)
        masterKeyRef.current = masterKey

        const decryptedItems = await decryptAllItems(masterKey)
        setItems(decryptedItems)
        setIsLocked(false)
        setError(null)
        return true
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to unlock vault')
        return false
      } finally {
        setIsLoading(false)
      }
    },
    [user, isOnline, decryptAllItems]
  )

  const refetchItems = useCallback(async () => {
    if (!masterKeyRef.current || isLocked) return
    setIsLoading(true)
    try {
      const decrypted = await decryptAllItems(masterKeyRef.current)
      setItems(decrypted)
    } finally {
      setIsLoading(false)
    }
  }, [isLocked, decryptAllItems])

  // Create new encrypted item (offline-first)
  const createVaultItem = useCallback(
    async (
      input: CreateVaultItemInput
    ): Promise<DecryptedVaultItem | null> => {
      if (!user || !masterKeyRef.current) {
        setError('Vault is locked')
        return null
      }

      try {
        setIsActionLoading(true)
        setError(null)

        const { ciphertext, iv } = await encryptVaultPayload(
          input.payload,
          masterKeyRef.current
        )

        const id = crypto.randomUUID()
        const now = new Date().toISOString()
        const encryptedRow: VaultItem = {
          id,
          user_id: user.id,
          title: input.title.trim(),
          category: input.category,
          encrypted_payload: ciphertext,
          iv,
          sort_order: input.sort_order ?? null,
          created_at: now,
          updated_at: now,
        }

        const newItem: DecryptedVaultItem = {
          id,
          userId: user.id,
          title: encryptedRow.title,
          category: input.category,
          payload: input.payload,
          createdAt: now,
          updatedAt: now,
          sort_order: encryptedRow.sort_order,
        }

        setItems((prev) => sortVaultItems([newItem, ...prev]))
        await putCachedVaultItem(encryptedRow)

        if (!isOnline) {
          await enqueueUpsert('vault_items', user.id, id, encryptedRow, true)
          return newItem
        }

        try {
          const { error: insertErr } = await supabase
            .from('vault_items')
            .upsert(encryptedRow, { onConflict: 'id' })
          if (insertErr) throw insertErr
        } catch (err) {
          if (isNetworkError(err)) {
            await enqueueUpsert('vault_items', user.id, id, encryptedRow, true)
            return newItem
          }
          throw err
        }

        return newItem
      } catch (err: unknown) {
        setError(
          err instanceof Error ? err.message : 'Failed to save encrypted item'
        )
        return null
      } finally {
        setIsActionLoading(false)
      }
    },
    [user, isOnline]
  )

  // Update existing item (offline-first)
  const updateVaultItem = useCallback(
    async (id: string, input: UpdateVaultItemInput): Promise<boolean> => {
      if (!user || !masterKeyRef.current) {
        setError('Vault is locked')
        return false
      }

      try {
        setIsActionLoading(true)
        setError(null)

        const existingDecrypted = items.find((i) => i.id === id)
        if (!existingDecrypted) return false

        const nextTitle =
          input.title !== undefined
            ? input.title.trim()
            : existingDecrypted.title
        const nextCategory = (input.category ||
          existingDecrypted.category) as VaultCategory
        const nextPayload =
          input.payload !== undefined
            ? input.payload
            : existingDecrypted.payload
        const nextSortOrder =
          input.sort_order !== undefined
            ? input.sort_order
            : existingDecrypted.sort_order ?? null
        const now = new Date().toISOString()

        const { ciphertext, iv } = await encryptVaultPayload(
          nextPayload,
          masterKeyRef.current
        )

        const encryptedRow: VaultItem = {
          id,
          user_id: user.id,
          title: nextTitle,
          category: nextCategory,
          encrypted_payload: ciphertext,
          iv,
          sort_order: nextSortOrder,
          created_at: existingDecrypted.createdAt,
          updated_at: now,
        }

        setItems((prev) =>
          sortVaultItems(
            prev.map((item) =>
              item.id === id
                ? {
                    ...item,
                    title: nextTitle,
                    category: nextCategory,
                    payload: nextPayload,
                    updatedAt: now,
                    sort_order: nextSortOrder,
                  }
                : item
            )
          )
        )
        await putCachedVaultItem(encryptedRow)

        if (!isOnline) {
          await enqueueUpsert('vault_items', user.id, id, encryptedRow, false)
          return true
        }

        try {
          const { error: updateErr } = await supabase
            .from('vault_items')
            .upsert(encryptedRow, { onConflict: 'id' })
          if (updateErr) throw updateErr
        } catch (err) {
          if (isNetworkError(err)) {
            await enqueueUpsert('vault_items', user.id, id, encryptedRow, false)
            return true
          }
          throw err
        }

        return true
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to update item')
        return false
      } finally {
        setIsActionLoading(false)
      }
    },
    [user, isOnline, items]
  )

  // Reorder Vault items (offline-first)
  const reorderVaultItems = useCallback(
    async (
      activeId: string,
      overId: string,
      currentList?: DecryptedVaultItem[]
    ): Promise<boolean> => {
      if (!user || isLocked) return false
      if (activeId === overId) return true

      const list = currentList && currentList.length > 0 ? currentList : items
      const oldIndex = list.findIndex((i) => i.id === activeId)
      const newIndex = list.findIndex((i) => i.id === overId)
      if (oldIndex === -1 || newIndex === -1 || oldIndex === newIndex)
        return false

      const reordered = arrayMove(list, oldIndex, newIndex)
      const prevItem = newIndex > 0 ? reordered[newIndex - 1] : null
      const nextItem =
        newIndex < reordered.length - 1 ? reordered[newIndex + 1] : null

      let calculatedSortOrder: number
      if (!prevItem && nextItem) {
        const nextOrder =
          typeof nextItem.sort_order === 'number' ? nextItem.sort_order : 1000
        calculatedSortOrder = nextOrder - 100
      } else if (prevItem && !nextItem) {
        const prevOrder =
          typeof prevItem.sort_order === 'number' ? prevItem.sort_order : 1000
        calculatedSortOrder = prevOrder + 100
      } else if (prevItem && nextItem) {
        const prevOrder =
          typeof prevItem.sort_order === 'number' ? prevItem.sort_order : 1000
        let nextOrder =
          typeof nextItem.sort_order === 'number'
            ? nextItem.sort_order
            : prevOrder + 200
        if (nextOrder <= prevOrder) {
          nextOrder = prevOrder + 200
        }
        calculatedSortOrder = (prevOrder + nextOrder) / 2
      } else {
        calculatedSortOrder = 1000
      }

      return updateVaultItem(activeId, { sort_order: calculatedSortOrder })
    },
    [user, isLocked, items, updateVaultItem]
  )

  // Delete item (offline-first)
  const deleteVaultItem = useCallback(
    async (id: string): Promise<boolean> => {
      if (!user) return false

      try {
        setIsActionLoading(true)
        setError(null)

        setItems((prev) => prev.filter((item) => item.id !== id))
        await deleteCachedVaultItem(id)

        if (!isOnline) {
          await enqueueDelete('vault_items', user.id, id)
          return true
        }

        try {
          const { error: delErr } = await supabase
            .from('vault_items')
            .delete()
            .eq('id', id)
            .eq('user_id', user.id)
          if (delErr) throw delErr
        } catch (err) {
          if (isNetworkError(err)) {
            await enqueueDelete('vault_items', user.id, id)
            return true
          }
          throw err
        }

        return true
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to delete item')
        return false
      } finally {
        setIsActionLoading(false)
      }
    },
    [user, isOnline]
  )

  // Reset idle timer handler
  const resetIdleTimer = useCallback(() => {
    if (isLocked) return

    lastActivityRef.current = Date.now()

    if (idleTimerRef.current !== null) {
      window.clearTimeout(idleTimerRef.current)
    }

    idleTimerRef.current = window.setTimeout(() => {
      lockVault()
    }, IDLE_LOCK_MS)
  }, [isLocked, lockVault])

  // Setup idle timeout & visibility listeners when vault is unlocked
  useEffect(() => {
    if (isLocked) {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current)
        idleTimerRef.current = null
      }
      return
    }

    resetIdleTimer()

    let lastHandled = 0
    const handleActivity = () => {
      const now = Date.now()
      if (now - lastHandled > 1000) {
        lastHandled = now
        resetIdleTimer()
      }
    }

    const handleVisibilityChange = () => {
      if (document.hidden) {
        lockVault()
      }
    }

    window.addEventListener('mousedown', handleActivity, { passive: true })
    window.addEventListener('keydown', handleActivity, { passive: true })
    window.addEventListener('touchstart', handleActivity, { passive: true })
    window.addEventListener('scroll', handleActivity, { passive: true })
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      if (idleTimerRef.current !== null) {
        window.clearTimeout(idleTimerRef.current)
        idleTimerRef.current = null
      }
      window.removeEventListener('mousedown', handleActivity)
      window.removeEventListener('keydown', handleActivity)
      window.removeEventListener('touchstart', handleActivity)
      window.removeEventListener('scroll', handleActivity)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [isLocked, resetIdleTimer, lockVault])

  return (
    <VaultContext.Provider
      value={{
        isConfigured,
        isLocked,
        isLoading,
        isActionLoading,
        error,
        items,
        setupPin,
        unlockVault,
        lockVault,
        createVaultItem,
        updateVaultItem,
        deleteVaultItem,
        reorderVaultItems,
        refetchItems,
        checkVaultConfig,
        clearError,
      }}
    >
      {children}
    </VaultContext.Provider>
  )
}
