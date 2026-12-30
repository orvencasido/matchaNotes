import { useMemo, useCallback } from 'react'
import { useNotes, type SaveStatus } from './useNotes'
import type { Note } from '@/types'
import {
  type Course,
  type CourseMetadata,
  type CreateCourseInput,
  type UpdateCourseInput,
  calculateCourseProgress,
} from '@/types/course'

const COURSE_CATEGORY = 'Course'

const DEFAULT_METADATA: CourseMetadata = {
  url: '',
  platform: '',
  instructor: '',
  topic: 'General',
  status: 'in_progress',
  lessons: [],
  manualProgress: 0,
  targetDate: '',
  notes: '',
}

function parseCourseFromNote(note: Note): Course {
  let meta: Partial<CourseMetadata> = {}
  if (note.content) {
    try {
      const parsed = JSON.parse(note.content)
      if (parsed && typeof parsed === 'object') {
        meta = parsed as Partial<CourseMetadata>
      }
    } catch {
      // Fallback if content was plain text
      meta = { notes: note.content }
    }
  }

  const lessons = Array.isArray(meta.lessons) ? meta.lessons : []
  const manualProgress =
    typeof meta.manualProgress === 'number' ? meta.manualProgress : 0

  return {
    id: note.id,
    title: note.title || 'Untitled Course',
    is_pinned: note.is_pinned,
    sort_order: note.sort_order,
    created_at: note.created_at,
    updated_at: note.updated_at,
    url: typeof meta.url === 'string' ? meta.url : DEFAULT_METADATA.url,
    platform:
      typeof meta.platform === 'string'
        ? meta.platform
        : DEFAULT_METADATA.platform,
    instructor:
      typeof meta.instructor === 'string'
        ? meta.instructor
        : DEFAULT_METADATA.instructor,
    topic:
      typeof meta.topic === 'string' && meta.topic
        ? meta.topic
        : DEFAULT_METADATA.topic,
    status:
      meta.status === 'not_started' ||
      meta.status === 'in_progress' ||
      meta.status === 'completed' ||
      meta.status === 'paused'
        ? meta.status
        : DEFAULT_METADATA.status,
    lessons,
    manualProgress,
    targetDate:
      typeof meta.targetDate === 'string'
        ? meta.targetDate
        : DEFAULT_METADATA.targetDate,
    notes: typeof meta.notes === 'string' ? meta.notes : DEFAULT_METADATA.notes,
    progress: calculateCourseProgress(lessons, manualProgress),
  }
}

function serializeCourseMetadata(meta: CourseMetadata): string {
  return JSON.stringify(meta)
}

export interface UseCoursesReturn {
  courses: Course[]
  isLoading: boolean
  error: string | null
  saveStatus: SaveStatus
  createCourse: (input: CreateCourseInput) => Promise<Course | null>
  updateCourse: (id: string, updates: UpdateCourseInput) => Promise<boolean>
  saveCourseDebounced: (
    id: string,
    updates: UpdateCourseInput,
    delayMs?: number
  ) => void
  flushPendingSave: () => Promise<void>
  deleteCourse: (id: string) => Promise<boolean>
  togglePin: (id: string) => Promise<boolean>
}

export function useCourses(): UseCoursesReturn {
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
  } = useNotes()

  const courseNotes = useMemo(() => {
    return notes.filter((n) => (n.category || '').toLowerCase() === 'course')
  }, [notes])

  const courses = useMemo(() => {
    return courseNotes.map(parseCourseFromNote)
  }, [courseNotes])

  const createCourse = useCallback(
    async (input: CreateCourseInput): Promise<Course | null> => {
      const metadata: CourseMetadata = {
        url: input.url?.trim() || '',
        platform: input.platform?.trim() || '',
        instructor: input.instructor?.trim() || '',
        topic: input.topic?.trim() || 'General',
        status: input.status || 'in_progress',
        lessons: input.lessons || [],
        manualProgress: input.manualProgress ?? 0,
        targetDate: input.targetDate || '',
        notes: input.notes || '',
      }

      const tags = [metadata.topic, metadata.platform]
        .map((t) => t.trim())
        .filter(Boolean)

      const created = await createNote({
        title: input.title.trim() || 'Untitled Course',
        content: serializeCourseMetadata(metadata),
        category: COURSE_CATEGORY,
        tags,
      })

      return created ? parseCourseFromNote(created) : null
    },
    [createNote]
  )

  const buildNoteUpdates = useCallback(
    (id: string, updates: UpdateCourseInput) => {
      const existing = courses.find((c) => c.id === id)
      if (!existing) return null

      const nextMeta: CourseMetadata = {
        url: updates.url !== undefined ? updates.url : existing.url,
        platform:
          updates.platform !== undefined ? updates.platform : existing.platform,
        instructor:
          updates.instructor !== undefined
            ? updates.instructor
            : existing.instructor,
        topic: updates.topic !== undefined ? updates.topic : existing.topic,
        status: updates.status !== undefined ? updates.status : existing.status,
        lessons:
          updates.lessons !== undefined ? updates.lessons : existing.lessons,
        manualProgress:
          updates.manualProgress !== undefined
            ? updates.manualProgress
            : existing.manualProgress,
        targetDate:
          updates.targetDate !== undefined
            ? updates.targetDate
            : existing.targetDate,
        notes: updates.notes !== undefined ? updates.notes : existing.notes,
      }

      const tags = [nextMeta.topic, nextMeta.platform]
        .map((t) => t.trim())
        .filter(Boolean)

      return {
        title: updates.title !== undefined ? updates.title : existing.title,
        content: serializeCourseMetadata(nextMeta),
        tags,
      }
    },
    [courses]
  )

  const updateCourse = useCallback(
    async (id: string, updates: UpdateCourseInput): Promise<boolean> => {
      const noteUpdates = buildNoteUpdates(id, updates)
      if (!noteUpdates) return false
      return updateNote(id, noteUpdates)
    },
    [buildNoteUpdates, updateNote]
  )

  const saveCourseDebounced = useCallback(
    (id: string, updates: UpdateCourseInput, delayMs = 500) => {
      const noteUpdates = buildNoteUpdates(id, updates)
      if (!noteUpdates) return
      saveNoteDebounced(id, noteUpdates, delayMs)
    },
    [buildNoteUpdates, saveNoteDebounced]
  )

  return {
    courses,
    isLoading,
    error,
    saveStatus,
    createCourse,
    updateCourse,
    saveCourseDebounced,
    flushPendingSave,
    deleteCourse: deleteNote,
    togglePin,
  }
}
