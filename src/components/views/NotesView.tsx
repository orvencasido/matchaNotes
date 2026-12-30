import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  rectSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  FileText,
  Pin,
  Clock,
  Plus,
  Loader2,
  Tag,
  AlertCircle,
  GripVertical,
} from 'lucide-react'
import { useNotes } from '@/hooks/useNotes'
import { useUI } from '@/hooks/useUI'
import { NoteEditor } from '@/components/notes/NoteEditor'
import type { Note } from '@/types'

// Format date nicely
const formatDate = (isoString: string): string => {
  try {
    const date = new Date(isoString)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMins / 60)
    const diffDays = Math.floor(diffHours / 24)

    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays === 1) return 'Yesterday'
    if (diffDays < 7) return `${diffDays}d ago`
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  } catch {
    return ''
  }
}

interface SortableNoteCardProps {
  note: Note
  onSelect: (note: Note) => void
  getCleanPreview: (content: string) => string
}

const SortableNoteCard: React.FC<SortableNoteCardProps> = ({
  note,
  onSelect,
  getCleanPreview,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: note.id })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  }

  const preview = getCleanPreview(note.content)

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative h-full ${
        isDragging ? 'z-30 opacity-90 scale-[1.02]' : ''
      }`}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(note)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onSelect(note)
          }
        }}
        className={`h-full min-h-[148px] w-full text-left rounded-2xl p-4 sm:p-5 border transition-all duration-150 cursor-pointer flex flex-col justify-between active:scale-[0.99] ${
          isDragging
            ? 'border-[#2D4739]/40 bg-[#F4F3EE] shadow-lg ring-1 ring-[#2D4739]/25'
            : note.is_pinned
              ? 'border-[#4E6E58]/30 bg-[#E8EFE8]/30 hover:bg-[#E8EFE8]/55 hover:border-[#4E6E58]/50 shadow-[0_1px_2px_rgba(25,34,28,0.03)] hover:shadow-[0_6px_18px_rgba(45,71,57,0.08)]'
              : 'border-[#E4E3DC] bg-[#F4F3EE]/55 hover:bg-[#F4F3EE] hover:border-[#4E6E58]/40 shadow-[0_1px_2px_rgba(25,34,28,0.03)] hover:shadow-[0_6px_18px_rgba(45,71,57,0.07)]'
        }`}
      >
        {/* Top: Title, Pin & Drag Handle */}
        <div>
          <div className="flex items-start justify-between gap-2">
            <h3 className="font-semibold text-sm sm:text-[15px] text-[#19221C] group-hover:text-[#2D4739] leading-snug line-clamp-2 transition-colors">
              {note.title || 'Untitled Note'}
            </h3>

            <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-0.5">
              {note.is_pinned && (
                <span
                  className="p-1 rounded-md text-[#4E6E58]"
                  title="Pinned note"
                >
                  <Pin className="w-3.5 h-3.5 fill-[#4E6E58]" />
                </span>
              )}
              <button
                type="button"
                {...attributes}
                {...listeners}
                onClick={(e) => e.stopPropagation()}
                aria-label="Drag to reorder note"
                className="p-1 text-[#8A968F] opacity-40 sm:opacity-0 group-hover:opacity-75 hover:opacity-100 hover:text-[#2D4739] transition-opacity cursor-grab active:cursor-grabbing touch-none rounded-md"
              >
                <GripVertical className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Subtle Content Preview */}
          <p className="text-xs text-[#5C6861] line-clamp-2 leading-relaxed mt-2 font-sans">
            {preview}
          </p>
        </div>

        {/* Footer: Updated Time, Tags & Category */}
        <div className="flex items-center justify-between gap-2 mt-4 pt-3 border-t border-[#E4E3DC]/80 text-[10px] text-[#8A968F]">
          <span className="inline-flex items-center gap-1 shrink-0">
            <Clock className="w-2.5 h-2.5" />
            {formatDate(note.updated_at)}
          </span>

          <div className="flex items-center gap-1.5 min-w-0">
            {note.tags && note.tags.length > 0 && (
              <span className="inline-flex items-center gap-0.5 text-[#5C6861] truncate max-w-[90px]">
                <Tag className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">{note.tags[0]}</span>
                {note.tags.length > 1 && (
                  <span className="shrink-0">+{note.tags.length - 1}</span>
                )}
              </span>
            )}
            <span className="px-2 py-0.5 rounded-full bg-[#E8EFE8] text-[#23392D] font-medium shrink-0">
              {note.category || 'General'}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}

export const NotesView: React.FC = () => {
  const {
    searchQuery,
    activeFilter,
    headerActionTrigger,
    setIsNoteFullscreen,
    notesResetTrigger,
  } = useUI()
  const {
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
  } = useNotes()

  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null)

  // Track headerActionTrigger and notesResetTrigger
  const lastActionTriggerRef = useRef(headerActionTrigger)
  const lastNotesResetRef = useRef(notesResetTrigger)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 120,
        tolerance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  )

  // Clean note content preview (strip markdown symbols)
  const getCleanPreview = useCallback((content: string): string => {
    if (!content) return 'No additional text'
    const cleaned = content
      .replace(/^#+\s+/gm, '') // Remove heading markers
      .replace(/^[-*]\s*\[[ xX]\]\s*/gm, '') // Remove checkbox markers
      .replace(/^[-*]\s+/gm, '') // Remove list markers
      .replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '') // Remove images
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1') // Flatten links
      .replace(/[*_`#]/g, '') // Remove styling chars
      .replace(/\n+/g, ' ') // Flatten newlines
      .trim()
    return cleaned || 'No additional text'
  }, [])

  // Filter notes based on searchQuery and activeFilter
  const filteredNotes = useMemo(() => {
    return notes.filter((note) => {
      // 1. Search Query Filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchesTitle = note.title.toLowerCase().includes(q)
        const matchesContent = note.content.toLowerCase().includes(q)
        const matchesTags = note.tags?.some((t) => t.toLowerCase().includes(q))
        const matchesCategory = note.category?.toLowerCase().includes(q)

        if (!matchesTitle && !matchesContent && !matchesTags && !matchesCategory) {
          return false
        }
      }

      // 2. Category Filter
      if (activeFilter === 'all') return true
      if (activeFilter === 'pinned') return note.is_pinned

      const noteCat = (note.category || '').toLowerCase()
      const filterCat = activeFilter.toLowerCase()

      if (filterCat === 'to-do' || filterCat === 'todo') {
        return noteCat === 'to-do' || noteCat === 'todo'
      }

      return noteCat === filterCat
    })
  }, [notes, searchQuery, activeFilter])

  // Active expanded note (null when browsing the All Notes grid)
  const selectedNote = useMemo(() => {
    if (!selectedNoteId) return null
    return notes.find((n) => n.id === selectedNoteId) || null
  }, [notes, selectedNoteId])

  // Keep layout fullscreen flag synchronized with whether a note is currently expanded
  useEffect(() => {
    setIsNoteFullscreen(Boolean(selectedNote))
  }, [selectedNote, setIsNoteFullscreen])

  // Reset fullscreen state on unmount
  useEffect(() => {
    return () => {
      setIsNoteFullscreen(false)
    }
  }, [setIsNoteFullscreen])

  // Return to grid when "All Notes" nav item is clicked
  useEffect(() => {
    if (notesResetTrigger > lastNotesResetRef.current) {
      lastNotesResetRef.current = notesResetTrigger
      if (selectedNoteId) {
        flushPendingSave().finally(() => {
          setSelectedNoteId(null)
        })
      }
    }
  }, [notesResetTrigger, selectedNoteId, flushPendingSave])

  // Create new note action
  const handleCreateNewNote = useCallback(
    async (categoryName?: string) => {
      await flushPendingSave()
      const newNote = await createNote({
        title: '',
        content: '',
        category:
          categoryName ||
          (activeFilter !== 'all' && activeFilter !== 'pinned' ? activeFilter : 'General'),
        tags: [],
      })
      if (newNote) {
        setSelectedNoteId(newNote.id)
      }
    },
    [flushPendingSave, createNote, activeFilter]
  )

  // Respond to rapid Add button in Header
  useEffect(() => {
    if (headerActionTrigger > lastActionTriggerRef.current) {
      lastActionTriggerRef.current = headerActionTrigger
      handleCreateNewNote()
    }
  }, [headerActionTrigger, handleCreateNewNote])

  const handleSelectNote = async (note: Note) => {
    await flushPendingSave()
    setSelectedNoteId(note.id)
  }

  const handleBackToGrid = async () => {
    await flushPendingSave()
    setSelectedNoteId(null)
  }

  const handleDelete = async (id: string) => {
    const success = await deleteNote(id)
    if (success && selectedNoteId === id) {
      setSelectedNoteId(null)
    }
    return success
  }

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const { active, over } = event
      if (!over || active.id === over.id) return
      reorderNotes(String(active.id), String(over.id), filteredNotes)
    },
    [reorderNotes, filteredNotes]
  )

  // Full-screen expanded view for the selected note
  if (selectedNote) {
    return (
      <div className="h-full w-full flex flex-col bg-[#FBFBF9] overflow-hidden">
        <NoteEditor
          key={selectedNote.id}
          note={selectedNote}
          saveStatus={saveStatus}
          onSaveDebounced={saveNoteDebounced}
          onSaveImmediate={updateNote}
          onTogglePin={togglePin}
          onDeleteNote={handleDelete}
          onBack={handleBackToGrid}
        />
      </div>
    )
  }

  // All Notes card grid view
  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-5">
      {/* Subheader summary bar */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs text-[#5C6861] min-w-0">
          <span className="font-semibold text-sm text-[#19221C]">
            {filteredNotes.length} {filteredNotes.length === 1 ? 'Note' : 'Notes'}
          </span>
          {activeFilter !== 'all' && (
            <span className="px-2 py-0.5 rounded-full bg-[#E8EFE8] text-[#23392D] text-[11px] font-medium capitalize">
              {activeFilter}
            </span>
          )}
          {searchQuery && (
            <span className="text-xs text-[#8A968F] truncate max-w-[180px] sm:max-w-xs">
              matching &quot;{searchQuery}&quot;
            </span>
          )}
        </div>
      </div>

      {/* Error notification banner */}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="truncate">{error}</span>
        </div>
      )}

      {/* Notes Grid / Loading / Empty states */}
      {isLoading && notes.length === 0 ? (
        <div className="py-24 flex flex-col items-center justify-center text-xs text-[#5C6861] gap-2.5">
          <Loader2 className="w-5 h-5 animate-spin text-[#2D4739]" />
          <span>Loading your notes...</span>
        </div>
      ) : filteredNotes.length === 0 ? (
        <div className="py-20 flex flex-col items-center justify-center text-center text-[#5C6861]">
          <div className="w-12 h-12 rounded-2xl bg-[#F4F3EE] border border-[#E4E3DC] flex items-center justify-center text-[#4E6E58] mb-3">
            <FileText className="w-6 h-6" />
          </div>
          <h3 className="font-semibold text-sm text-[#19221C]">No notes found</h3>
          <p className="text-xs text-[#5C6861] mt-1 max-w-xs">
            {searchQuery || activeFilter !== 'all'
              ? 'Try clearing your search or switching category filters.'
              : 'Create your first note to see it appear here.'}
          </p>
          <button
            type="button"
            onClick={() => handleCreateNewNote()}
            className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2D4739] hover:bg-[#23392D] text-[#FBFBF9] text-xs font-medium transition shadow-xs active:scale-95 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Note</span>
          </button>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={filteredNotes.map((n) => n.id)}
            strategy={rectSortingStrategy}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
              {filteredNotes.map((note) => (
                <SortableNoteCard
                  key={note.id}
                  note={note}
                  onSelect={handleSelectNote}
                  getCleanPreview={getCleanPreview}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  )
}
