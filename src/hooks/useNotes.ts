import { useState, useEffect, useCallback, useRef } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import { supabase } from '@/lib/supabase'
import { useAuth } from './useAuth'
import { useNetworkStatus } from './useNetworkStatus'
import {
  getCachedNotes,
  putCachedNote,
  deleteCachedNote,
  replaceCachedNotes,
  enqueueUpsert,
  enqueueDelete,
  getSyncQueue,
} from '@/lib/offlineDb'
import { flushSyncQueue, isNetworkError } from '@/lib/syncEngine'
import type { Note, NoteInsert, NoteUpdate, CreateNoteInput } from '@/types'

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'offline' | 'error'

export type { CreateNoteInput }

export interface UseNotesReturn {
  notes: Note[]
  isLoading: boolean
  error: string | null
  saveStatus: SaveStatus
  createNote: (input?: CreateNoteInput) => Promise<Note | null>
  updateNote: (id: string, updates: Partial<NoteUpdate>) => Promise<boolean>
  saveNoteDebounced: (id: string, updates: Partial<NoteUpdate>, delayMs?: number) => void
  flushPendingSave: () => Promise<void>
  deleteNote: (id: string) => Promise<boolean>
  togglePin: (id: string) => Promise<boolean>
  reorderNotes: (activeId: string, overId: string, currentList?: Note[]) => Promise<boolean>
  refetchNotes: () => Promise<void>
}

function sortNotes(items: Note[]): Note[] {
  return [...items].sort((a, b) => {
    if (a.is_pinned !== b.is_pinned) {
      return a.is_pinned ? -1 : 1
    }
    const orderA = a.sort_order ?? Infinity
    const orderB = b.sort_order ?? Infinity
    if (orderA !== orderB) {
      return orderA - orderB
    }
    const dateA = new Date(a.updated_at).getTime()
    const dateB = new Date(b.updated_at).getTime()
    return dateB - dateA
  })
}

export function useNotes(): UseNotesReturn {
  const { user } = useAuth()
  const { isOnline } = useNetworkStatus()

  const [notes, setNotes] = useState<Note[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [error, setError] = useState<string | null>(null)
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle')

  const notesRef = useRef<Note[]>([])
  useEffect(() => {
    notesRef.current = notes
  }, [notes])

  const pendingSaveRef = useRef<{
    id: string
    updates: Partial<NoteUpdate>
    timer: ReturnType<typeof setTimeout>
  } | null>(null)

  // Reconcile cloud notes with any still-pending local mutations
  const syncAndFetchNotes = useCallback(async () => {
    if (!user) {
      setNotes([])
      setIsLoading(false)
      return
    }

    // 1. Load local cache immediately so UI is instant even offline
    const cached = await getCachedNotes(user.id)
    if (cached.length > 0 && notesRef.current.length === 0) {
      setNotes(sortNotes(cached))
      setIsLoading(false)
    }

    if (!isOnline) {
      setIsLoading(false)
      return
    }

    try {
      setError(null)
      // 2. Push any queued offline mutations first
      await flushSyncQueue(user.id, 'notes')

      // 3. Fetch latest cloud state
      const { data, error: fetchErr } = await supabase
        .from('notes')
        .select('*')
        .order('is_pinned', { ascending: false })
        .order('sort_order', { ascending: true, nullsFirst: false })
        .order('updated_at', { ascending: false })

      if (fetchErr) throw fetchErr

      // 4. Preserve any items still in queue (in case connectivity dropped mid-flush)
      const remainingQueue = await getSyncQueue(user.id, 'notes')
      const cloudMap = new Map<string, Note>()
      for (const n of data || []) {
        cloudMap.set(n.id, n)
      }
      for (const qItem of remainingQueue) {
        if (qItem.operation === 'delete') {
          cloudMap.delete(qItem.recordId)
        } else if (qItem.operation === 'upsert') {
          const localCopy = cached.find((c) => c.id === qItem.recordId) ||
            notesRef.current.find((c) => c.id === qItem.recordId)
          if (localCopy) {
            cloudMap.set(qItem.recordId, localCopy)
          }
        }
      }

      const merged = sortNotes(Array.from(cloudMap.values()))
      setNotes(merged)
      await replaceCachedNotes(user.id, merged)
    } catch (err: unknown) {
      if (!isNetworkError(err)) {
        const msg = err instanceof Error ? err.message : 'Failed to fetch notes'
        setError(msg)
      }
    } finally {
      setIsLoading(false)
    }
  }, [user, isOnline])

  // Initial load + automatic sync whenever connectivity returns
  useEffect(() => {
    let cancelled = false
    Promise.resolve().then(() => {
      if (!cancelled) {
        void syncAndFetchNotes()
      }
    })
    return () => {
      cancelled = true
    }
  }, [syncAndFetchNotes])

  // Sync automatically when returning to the PWA / browser tab
  useEffect(() => {
    if (!user) return

    const handleVisibilityChange = () => {
      if (!document.hidden && isOnline) {
        void syncAndFetchNotes()
      }
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [user, isOnline, syncAndFetchNotes])

  // Realtime subscription when online
  useEffect(() => {
    if (!user || !isOnline) return

    const channel = supabase
      .channel(`public:notes:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'notes',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const newNote = payload.new as Note
            putCachedNote(newNote)
            setNotes((prev) => {
              if (prev.some((n) => n.id === newNote.id)) return prev
              return sortNotes([newNote, ...prev])
            })
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Note
            putCachedNote(updated)
            setNotes((prev) =>
              sortNotes(prev.map((n) => (n.id === updated.id ? updated : n)))
            )
          } else if (payload.eventType === 'DELETE') {
            const oldId = payload.old.id
            deleteCachedNote(oldId)
            setNotes((prev) => prev.filter((n) => n.id !== oldId))
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(channel)
    }
  }, [user, isOnline])

  // Create note (works 100% offline with client-generated UUID)
  const createNote = useCallback(
    async (input?: CreateNoteInput): Promise<Note | null> => {
      if (!user) {
        setError('You must be signed in to create a note')
        return null
      }

      const now = new Date().toISOString()
      const id = crypto.randomUUID()
      const localNote: Note = {
        id,
        user_id: user.id,
        title: input?.title ?? '',
        content: input?.content ?? '',
        category: input?.category ?? 'General',
        is_pinned: input?.is_pinned ?? false,
        tags: input?.tags ?? [],
        sort_order: input?.sort_order ?? null,
        created_at: now,
        updated_at: now,
      }

      setError(null)
      setSaveStatus(isOnline ? 'saving' : 'offline')

      // Persist immediately to UI & IndexedDB
      setNotes((prev) => sortNotes([localNote, ...prev]))
      await putCachedNote(localNote)

      const insertPayload: NoteInsert = {
        id: localNote.id,
        user_id: localNote.user_id,
        title: localNote.title,
        content: localNote.content,
        category: localNote.category,
        is_pinned: localNote.is_pinned,
        tags: localNote.tags,
        sort_order: localNote.sort_order,
        created_at: localNote.created_at,
        updated_at: localNote.updated_at,
      }

      if (!isOnline) {
        await enqueueUpsert('notes', user.id, id, insertPayload, true)
        setSaveStatus('offline')
        return localNote
      }

      try {
        const { data, error: insertErr } = await supabase
          .from('notes')
          .upsert(insertPayload, { onConflict: 'id' })
          .select()
          .single()

        if (insertErr) throw insertErr

        if (data) {
          await putCachedNote(data)
          setNotes((prev) =>
            sortNotes(prev.map((n) => (n.id === data.id ? data : n)))
          )
        }
        setSaveStatus('saved')
        return data || localNote
      } catch (err: unknown) {
        if (isNetworkError(err)) {
          await enqueueUpsert('notes', user.id, id, insertPayload, true)
          setSaveStatus('offline')
          return localNote
        }
        const msg = err instanceof Error ? err.message : 'Failed to create note'
        setError(msg)
        setSaveStatus('error')
        return localNote
      }
    },
    [user, isOnline]
  )

  // Direct Update Note (offline-first)
  const updateNote = useCallback(
    async (id: string, updates: Partial<NoteUpdate>): Promise<boolean> => {
      if (!user) return false

      const now = new Date().toISOString()
      const existing = notesRef.current.find((n) => n.id === id)
      const updatedLocal: Note | null = existing
        ? { ...existing, ...updates, updated_at: now }
        : null

      setSaveStatus(isOnline ? 'saving' : 'offline')

      if (updatedLocal) {
        setNotes((prev) =>
          sortNotes(prev.map((n) => (n.id === id ? updatedLocal : n)))
        )
        await putCachedNote(updatedLocal)
      }

      const fullPayload: Record<string, unknown> = updatedLocal
        ? {
            id: updatedLocal.id,
            user_id: user.id,
            title: updatedLocal.title,
            content: updatedLocal.content,
            category: updatedLocal.category,
            is_pinned: updatedLocal.is_pinned,
            tags: updatedLocal.tags,
            sort_order: updatedLocal.sort_order,
            created_at: updatedLocal.created_at,
            updated_at: updatedLocal.updated_at,
          }
        : { ...updates, updated_at: now }

      if (!isOnline) {
        await enqueueUpsert('notes', user.id, id, fullPayload, false)
        setSaveStatus('offline')
        return true
      }

      try {
        const { error: updateErr } = await supabase
          .from('notes')
          .upsert(fullPayload as NoteInsert, { onConflict: 'id' })

        if (updateErr) throw updateErr

        setSaveStatus('saved')
        return true
      } catch (err: unknown) {
        if (isNetworkError(err)) {
          await enqueueUpsert('notes', user.id, id, fullPayload, false)
          setSaveStatus('offline')
          return true
        }
        const msg = err instanceof Error ? err.message : 'Failed to update note'
        setError(msg)
        setSaveStatus('error')
        return false
      }
    },
    [user, isOnline]
  )

  // Flush any pending debounced save immediately
  const flushPendingSave = useCallback(async () => {
    if (pendingSaveRef.current) {
      const { id, updates, timer } = pendingSaveRef.current
      clearTimeout(timer)
      pendingSaveRef.current = null
      await updateNote(id, updates)
    }
  }, [updateNote])

  // Debounced auto-save (immediately writes to local cache, debounces cloud push)
  const saveNoteDebounced = useCallback(
    (id: string, updates: Partial<NoteUpdate>, delayMs: number = 500) => {
      if (!user) return

      const now = new Date().toISOString()
      setNotes((prev) => {
        const next = prev.map((n) =>
          n.id === id ? { ...n, ...updates, updated_at: now } : n
        )
        const target = next.find((n) => n.id === id)
        if (target) {
          putCachedNote(target)
        }
        return next
      })
      setSaveStatus(isOnline ? 'saving' : 'offline')

      if (pendingSaveRef.current) {
        clearTimeout(pendingSaveRef.current.timer)
      }

      const mergedUpdates =
        pendingSaveRef.current?.id === id
          ? { ...pendingSaveRef.current.updates, ...updates }
          : updates

      const timer = setTimeout(async () => {
        pendingSaveRef.current = null
        await updateNote(id, mergedUpdates)
      }, delayMs)

      pendingSaveRef.current = { id, updates: mergedUpdates, timer }
    },
    [user, isOnline, updateNote]
  )

  // Toggle Pin
  const togglePin = useCallback(
    async (id: string): Promise<boolean> => {
      const note = notesRef.current.find((n) => n.id === id)
      if (!note) return false
      return updateNote(id, { is_pinned: !note.is_pinned })
    },
    [updateNote]
  )

  // Reorder Notes with fractional indexing (offline-first)
  const reorderNotes = useCallback(
    async (
      activeId: string,
      overId: string,
      currentList?: Note[]
    ): Promise<boolean> => {
      if (!user) return false
      if (activeId === overId) return true

      const list =
        currentList && currentList.length > 0 ? currentList : notesRef.current
      const oldIndex = list.findIndex((n) => n.id === activeId)
      const newIndex = list.findIndex((n) => n.id === overId)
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

      return updateNote(activeId, { sort_order: calculatedSortOrder })
    },
    [user, updateNote]
  )

  // Delete Note (offline-first)
  const deleteNote = useCallback(
    async (id: string): Promise<boolean> => {
      if (!user) return false

      if (pendingSaveRef.current?.id === id) {
        clearTimeout(pendingSaveRef.current.timer)
        pendingSaveRef.current = null
      }

      setNotes((prev) => prev.filter((n) => n.id !== id))
      await deleteCachedNote(id)

      if (!isOnline) {
        await enqueueDelete('notes', user.id, id)
        setSaveStatus('offline')
        return true
      }

      try {
        const { error: delErr } = await supabase
          .from('notes')
          .delete()
          .eq('id', id)

        if (delErr) throw delErr
        return true
      } catch (err: unknown) {
        if (isNetworkError(err)) {
          await enqueueDelete('notes', user.id, id)
          setSaveStatus('offline')
          return true
        }
        const msg = err instanceof Error ? err.message : 'Failed to delete note'
        setError(msg)
        syncAndFetchNotes()
        return false
      }
    },
    [user, isOnline, syncAndFetchNotes]
  )

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (pendingSaveRef.current) {
        clearTimeout(pendingSaveRef.current.timer)
      }
    }
  }, [])

  return {
    notes,
    isLoading,
    error,
    saveStatus,
    createNote,
    updateNote,
    saveNoteDebounced,
    flushPendingSave,
    deleteNote,
    togglePin,
    reorderNotes,
    refetchNotes: syncAndFetchNotes,
  }
}
