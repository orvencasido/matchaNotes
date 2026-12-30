export type CourseStatus = 'not_started' | 'in_progress' | 'completed' | 'paused'

export interface CourseLesson {
  id: string
  title: string
  completed: boolean
  duration?: string
}

export interface CourseMetadata {
  url: string
  platform: string
  instructor: string
  topic: string
  status: CourseStatus
  lessons: CourseLesson[]
  manualProgress: number
  targetDate: string
  notes: string
}

export interface Course {
  id: string
  title: string
  is_pinned: boolean
  sort_order: number | null
  created_at: string
  updated_at: string
  url: string
  platform: string
  instructor: string
  topic: string
  status: CourseStatus
  lessons: CourseLesson[]
  manualProgress: number
  targetDate: string
  notes: string
  progress: number
}

export interface CreateCourseInput {
  title: string
  url?: string
  platform?: string
  instructor?: string
  topic?: string
  status?: CourseStatus
  lessons?: CourseLesson[]
  manualProgress?: number
  targetDate?: string
  notes?: string
}

export interface UpdateCourseInput {
  title?: string
  url?: string
  platform?: string
  instructor?: string
  topic?: string
  status?: CourseStatus
  lessons?: CourseLesson[]
  manualProgress?: number
  targetDate?: string
  notes?: string
}

export const COURSE_TOPICS = [
  'Frontend',
  'Backend',
  'AI / ML',
  'Cloud & DevOps',
  'Design',
  'Data',
  'Mobile',
  'General',
] as const

export const COURSE_PLATFORMS = [
  'Udemy',
  'Coursera',
  'YouTube',
  'Frontend Masters',
  'freeCodeCamp',
  'Docs / Book',
] as const

export const COURSE_STATUS_LABELS: Record<CourseStatus, string> = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  paused: 'Paused',
  completed: 'Completed',
}

export function calculateCourseProgress(
  lessons: CourseLesson[],
  manualProgress: number
): number {
  if (lessons.length > 0) {
    const completedCount = lessons.filter((l) => l.completed).length
    return Math.round((completedCount / lessons.length) * 100)
  }
  return Math.max(0, Math.min(100, Math.round(manualProgress || 0)))
}

export function normalizeCourseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim()
  if (!trimmed) return ''
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}
