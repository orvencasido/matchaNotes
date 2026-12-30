import React, { useState } from 'react'
import {
  ArrowLeft,
  ExternalLink,
  Pin,
  Trash2,
  Pencil,
  Link2,
  Copy,
  Check,
  Plus,
  BookOpen,
  Calendar,
  User,
  Eye,
  Edit3,
  Clock,
  CheckCircle2,
} from 'lucide-react'
import { MarkdownRenderer } from '@/components/notes/MarkdownRenderer'
import { CourseFormModal } from './CourseFormModal'
import type { SaveStatus } from '@/hooks/useNotes'
import {
  COURSE_STATUS_LABELS,
  normalizeCourseUrl,
  calculateCourseProgress,
  type Course,
  type CourseLesson,
  type CourseStatus,
  type UpdateCourseInput,
} from '@/types/course'

interface CourseDetailViewProps {
  course: Course
  saveStatus: SaveStatus
  onUpdateImmediate: (id: string, updates: UpdateCourseInput) => Promise<boolean>
  onSaveDebounced: (
    id: string,
    updates: UpdateCourseInput,
    delayMs?: number
  ) => void
  onTogglePin: (id: string) => Promise<boolean>
  onDelete: (id: string) => Promise<boolean>
  onBack: () => void
}

const STATUSES: CourseStatus[] = ['not_started', 'in_progress', 'paused', 'completed']

const formatTargetDate = (dateStr: string): string => {
  if (!dateStr) return ''
  try {
    const [year, month, day] = dateStr.split('-').map(Number)
    const d = new Date(year, month - 1, day)
    return d.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  } catch {
    return dateStr
  }
}

export const CourseDetailView: React.FC<CourseDetailViewProps> = ({
  course,
  saveStatus,
  onUpdateImmediate,
  onSaveDebounced,
  onTogglePin,
  onDelete,
  onBack,
}) => {
  const [lessons, setLessons] = useState<CourseLesson[]>(course.lessons)
  const [manualProgress, setManualProgress] = useState<number>(course.manualProgress)
  const [status, setStatus] = useState<CourseStatus>(course.status)
  const [notes, setNotes] = useState<string>(course.notes)
  const [notesMode, setNotesMode] = useState<'preview' | 'write'>('preview')

  const [newLessonTitle, setNewLessonTitle] = useState('')
  const [newLessonDuration, setNewLessonDuration] = useState('')
  const [showEditModal, setShowEditModal] = useState(false)
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false)
  const [copiedUrl, setCopiedUrl] = useState(false)

  const progress = calculateCourseProgress(lessons, manualProgress)
  const completedLessonsCount = lessons.filter((l) => l.completed).length
  const normalizedUrl = normalizeCourseUrl(course.url)

  const handleStatusChange = async (nextStatus: CourseStatus) => {
    setStatus(nextStatus)
    await onUpdateImmediate(course.id, { status: nextStatus })
  }

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = newLessonTitle.trim()
    if (!trimmed) return

    const newLesson: CourseLesson = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: trimmed,
      completed: false,
      duration: newLessonDuration.trim() || undefined,
    }

    const nextLessons = [...lessons, newLesson]
    setLessons(nextLessons)
    setNewLessonTitle('')
    setNewLessonDuration('')

    const nextStatus: CourseStatus =
      status === 'completed' ? 'in_progress' : status
    if (nextStatus !== status) setStatus(nextStatus)

    await onUpdateImmediate(course.id, {
      lessons: nextLessons,
      status: nextStatus,
    })
  }

  const handleToggleLesson = async (lessonId: string) => {
    const nextLessons = lessons.map((l) =>
      l.id === lessonId ? { ...l, completed: !l.completed } : l
    )
    setLessons(nextLessons)

    const allDone =
      nextLessons.length > 0 && nextLessons.every((l) => l.completed)
    const anyDone = nextLessons.some((l) => l.completed)

    let nextStatus = status
    if (allDone) {
      nextStatus = 'completed'
    } else if (anyDone && (status === 'not_started' || status === 'completed')) {
      nextStatus = 'in_progress'
    }

    if (nextStatus !== status) setStatus(nextStatus)

    await onUpdateImmediate(course.id, {
      lessons: nextLessons,
      status: nextStatus,
    })
  }

  const handleDeleteLesson = async (lessonId: string) => {
    const nextLessons = lessons.filter((l) => l.id !== lessonId)
    setLessons(nextLessons)
    await onUpdateImmediate(course.id, { lessons: nextLessons })
  }

  const handleManualProgressChange = (val: number) => {
    const clamped = Math.max(0, Math.min(100, val))
    setManualProgress(clamped)

    let nextStatus = status
    if (clamped === 100) {
      nextStatus = 'completed'
    } else if (clamped > 0 && (status === 'not_started' || status === 'completed')) {
      nextStatus = 'in_progress'
    }

    if (nextStatus !== status) setStatus(nextStatus)
    onSaveDebounced(course.id, { manualProgress: clamped, status: nextStatus }, 350)
  }

  const handleNotesChange = (nextNotes: string) => {
    setNotes(nextNotes)
    onSaveDebounced(course.id, { notes: nextNotes }, 500)
  }

  const handleCopyUrl = async () => {
    if (!normalizedUrl) return
    try {
      await navigator.clipboard.writeText(normalizedUrl)
      setCopiedUrl(true)
      setTimeout(() => setCopiedUrl(false), 1800)
    } catch {
      // Ignore clipboard errors
    }
  }

  const handleSaveDetails = async (updates: UpdateCourseInput) => {
    if (updates.status) setStatus(updates.status)
    await onUpdateImmediate(course.id, updates)
  }

  const renderStatus = () => {
    switch (saveStatus) {
      case 'saving':
        return (
          <span className="flex items-center gap-1.5 text-[11px] text-[#5C6861] font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
            Saving...
          </span>
        )
      case 'saved':
        return (
          <span className="flex items-center gap-1.5 text-[11px] text-[#2D4739] font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-[#4E6E58]" />
            Saved
          </span>
        )
      case 'error':
        return (
          <span className="flex items-center gap-1.5 text-[11px] text-rose-600 font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
            Save error
          </span>
        )
      default:
        return (
          <span className="flex items-center gap-1.5 text-[11px] text-[#8A968F] font-mono">
            <span className="w-1.5 h-1.5 rounded-full bg-[#8A968F]/60" />
            Ready
          </span>
        )
    }
  }

  return (
    <div className="h-full flex flex-col bg-[#FBFBF9]">
      {/* Top Action Bar */}
      <header className="shrink-0 border-b border-[#E4E3DC] px-4 sm:px-6 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top,0px))] flex items-center justify-between gap-2 bg-[#FBFBF9]/95 backdrop-blur-xs select-none sticky top-0 z-20">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="px-2.5 py-1.5 -ml-1.5 text-[#5C6861] hover:text-[#19221C] hover:bg-[#F4F3EE] active:scale-95 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 text-xs font-medium"
            aria-label="Back to all courses"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>All Courses</span>
          </button>

          <span className="hidden sm:block h-4 w-px bg-[#E4E3DC]" aria-hidden="true" />
          <div className="hidden sm:block">{renderStatus()}</div>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5">
          {normalizedUrl && (
            <a
              href={normalizedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2D4739] hover:bg-[#23392D] text-[#FBFBF9] text-xs font-medium transition shadow-xs active:scale-95"
            >
              <span>Open Course</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}

          <button
            type="button"
            onClick={() => setShowEditModal(true)}
            title="Edit course details"
            className="p-2 rounded-lg text-[#5C6861] hover:text-[#19221C] hover:bg-[#F4F3EE] transition cursor-pointer"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => onTogglePin(course.id)}
            title={course.is_pinned ? 'Unpin course' : 'Pin course to top'}
            className={`p-2 rounded-lg transition cursor-pointer ${
              course.is_pinned
                ? 'bg-[#E8EFE8] text-[#23392D]'
                : 'text-[#5C6861] hover:text-[#19221C] hover:bg-[#F4F3EE]'
            }`}
          >
            <Pin
              className={`w-3.5 h-3.5 ${
                course.is_pinned ? 'fill-[#23392D]' : ''
              }`}
            />
          </button>

          {showDeleteConfirm ? (
            <div className="flex items-center gap-1 bg-[#F4F3EE] p-0.5 rounded-lg border border-[#E4E3DC]">
              <button
                type="button"
                onClick={() => onDelete(course.id)}
                className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-medium transition cursor-pointer"
              >
                Delete
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="px-1.5 py-1 rounded text-[#5C6861] hover:text-[#19221C] text-[10px] transition cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              title="Delete course"
              className="p-2 rounded-lg text-[#5C6861] hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </header>

      {/* Main Scrollable Content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
          {/* Course Summary & Progress Card */}
          <section className="rounded-2xl bg-[#F4F3EE]/70 border border-[#E4E3DC] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#E8EFE8] text-[#23392D] text-[11px] font-medium">
                    {course.topic}
                  </span>
                  {course.platform && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FBFBF9] border border-[#E4E3DC] text-[#5C6861] text-[11px] font-medium">
                      {course.platform}
                    </span>
                  )}
                </div>

                <h1 className="text-xl sm:text-2xl font-bold text-[#19221C] tracking-tight leading-snug">
                  {course.title}
                </h1>

                {(course.instructor || course.targetDate) && (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#5C6861]">
                    {course.instructor && (
                      <span className="inline-flex items-center gap-1.5">
                        <User className="w-3.5 h-3.5 text-[#8A968F]" />
                        {course.instructor}
                      </span>
                    )}
                    {course.targetDate && (
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5 text-[#8A968F]" />
                        Target: {formatTargetDate(course.targetDate)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Status Pills */}
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {STATUSES.map((s) => {
                  const isActive = status === s
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => handleStatusChange(s)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                        isActive
                          ? 'bg-[#2D4739] text-[#FBFBF9] shadow-xs'
                          : 'bg-[#FBFBF9] hover:bg-[#ECEAE3] text-[#5C6861] border border-[#E4E3DC]'
                      }`}
                    >
                      {COURSE_STATUS_LABELS[s]}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Direct Course Link Row */}
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[#FBFBF9] border border-[#E4E3DC]">
              <div className="flex items-center gap-2 min-w-0">
                <Link2 className="w-4 h-4 text-[#4E6E58] shrink-0" />
                {normalizedUrl ? (
                  <a
                    href={normalizedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-[#2D4739] hover:underline truncate font-medium"
                  >
                    {course.url}
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowEditModal(true)}
                    className="text-xs text-[#8A968F] hover:text-[#2D4739] transition cursor-pointer"
                  >
                    + Add a link to access this course
                  </button>
                )}
              </div>

              {normalizedUrl && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    title="Copy course link"
                    className="p-1.5 rounded-lg text-[#5C6861] hover:text-[#19221C] hover:bg-[#F4F3EE] transition cursor-pointer"
                  >
                    {copiedUrl ? (
                      <Check className="w-3.5 h-3.5 text-[#2D4739]" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <a
                    href={normalizedUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    title="Open in new tab"
                    className="p-1.5 rounded-lg text-[#5C6861] hover:text-[#2D4739] hover:bg-[#E8EFE8]/70 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>

            {/* Progress Bar Section */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#19221C] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#4E6E58]" />
                  Course Progress
                </span>
                <div className="flex items-center gap-2">
                  {lessons.length > 0 && (
                    <span className="text-[11px] text-[#5C6861]">
                      {completedLessonsCount} of {lessons.length} completed
                    </span>
                  )}
                  <span className="font-mono font-semibold text-[#2D4739]">
                    {progress}%
                  </span>
                </div>
              </div>

              <div className="h-2.5 w-full rounded-full bg-[#E8EFE8] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#2D4739] transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>

              {/* Manual Progress Slider when no lessons are added yet */}
              {lessons.length === 0 && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-3 flex-1 min-w-[180px]">
                    <span className="text-[11px] text-[#5C6861] shrink-0">
                      Adjust progress:
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={manualProgress}
                      onChange={(e) =>
                        handleManualProgressChange(Number(e.target.value))
                      }
                      className="flex-1 accent-[#2D4739] cursor-pointer"
                      aria-label="Course progress percentage"
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    {[25, 50, 75, 100].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleManualProgressChange(preset)}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-mono transition cursor-pointer ${
                          manualProgress === preset
                            ? 'bg-[#2D4739] text-[#FBFBF9]'
                            : 'bg-[#FBFBF9] border border-[#E4E3DC] text-[#5C6861] hover:text-[#19221C]'
                        }`}
                      >
                        {preset}%
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Two-column Workspace: Curriculum Checklist + Study Notes */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            {/* Left: Curriculum / Modules Checklist */}
            <section className="rounded-2xl bg-[#FBFBF9] border border-[#E4E3DC] overflow-hidden">
              <div className="px-4 sm:px-5 py-3.5 border-b border-[#E4E3DC] bg-[#F4F3EE]/50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BookOpen className="w-4 h-4 text-[#2D4739]" />
                  <h2 className="text-xs font-semibold text-[#19221C] uppercase tracking-wider font-mono">
                    Curriculum ({completedLessonsCount}/{lessons.length})
                  </h2>
                </div>
              </div>

              {/* Add Lesson Form */}
              <form
                onSubmit={handleAddLesson}
                className="p-3.5 border-b border-[#E4E3DC] flex items-center gap-2 bg-[#FBFBF9]"
              >
                <input
                  type="text"
                  value={newLessonTitle}
                  onChange={(e) => setNewLessonTitle(e.target.value)}
                  placeholder="Add a module or lesson..."
                  className="flex-1 min-w-0 px-3 py-2 text-xs sm:text-sm bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] outline-none transition"
                />
                <input
                  type="text"
                  value={newLessonDuration}
                  onChange={(e) => setNewLessonDuration(e.target.value)}
                  placeholder="e.g. 20m"
                  className="w-20 px-2.5 py-2 text-xs bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] outline-none transition hidden sm:block"
                />
                <button
                  type="submit"
                  disabled={!newLessonTitle.trim()}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[#2D4739] hover:bg-[#23392D] disabled:opacity-40 text-[#FBFBF9] text-xs font-medium transition cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </form>

              {/* Lesson Items */}
              {lessons.length === 0 ? (
                <div className="p-8 text-center text-xs text-[#8A968F] space-y-1">
                  <p className="font-medium text-[#5C6861]">No modules added yet</p>
                  <p>
                    Add lessons above to auto-calculate your progress bar as you check them off.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#E4E3DC]">
                  {lessons.map((lesson, idx) => (
                    <div
                      key={lesson.id}
                      className="flex items-center gap-3 px-4 py-3 hover:bg-[#F4F3EE]/50 group transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleLesson(lesson.id)}
                        className={`w-4 h-4 rounded border flex items-center justify-center transition-all shrink-0 cursor-pointer ${
                          lesson.completed
                            ? 'bg-[#2D4739] border-[#2D4739] text-[#FBFBF9]'
                            : 'border-[#5C6861]/45 bg-[#FBFBF9] hover:border-[#2D4739]'
                        }`}
                        aria-label={
                          lesson.completed
                            ? 'Mark lesson incomplete'
                            : 'Mark lesson complete'
                        }
                      >
                        {lesson.completed && (
                          <Check className="w-3 h-3 stroke-[2.5]" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleLesson(lesson.id)}
                        className="flex-1 text-left min-w-0 cursor-pointer flex items-baseline gap-2"
                      >
                        <span className="font-mono text-[10px] text-[#8A968F] shrink-0">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span
                          className={`text-xs sm:text-sm leading-snug break-words transition-colors ${
                            lesson.completed
                              ? 'line-through text-[#8A968F]'
                              : 'text-[#19221C]'
                          }`}
                        >
                          {lesson.title}
                        </span>
                      </button>

                      {lesson.duration && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[#8A968F] shrink-0">
                          <Clock className="w-2.5 h-2.5" />
                          {lesson.duration}
                        </span>
                      )}

                      <button
                        type="button"
                        onClick={() => handleDeleteLesson(lesson.id)}
                        title="Remove lesson"
                        className="p-1 rounded text-[#8A968F] hover:text-rose-600 hover:bg-rose-50 opacity-70 sm:opacity-0 group-hover:opacity-100 transition cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Right: Study Notes & Key Takeaways (Preview-first Markdown) */}
            <section className="rounded-2xl bg-[#FBFBF9] border border-[#E4E3DC] overflow-hidden">
              <div className="px-4 sm:px-5 py-2.5 border-b border-[#E4E3DC] bg-[#F4F3EE]/50 flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-[#19221C] uppercase tracking-wider font-mono">
                  Study Notes
                </h2>

                <div className="flex items-center gap-1 bg-[#FBFBF9] p-0.5 rounded-lg border border-[#E4E3DC]">
                  <button
                    type="button"
                    onClick={() => setNotesMode('preview')}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
                      notesMode === 'preview'
                        ? 'bg-[#E8EFE8] text-[#23392D]'
                        : 'text-[#5C6861] hover:text-[#19221C]'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    <span>Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNotesMode('write')}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition cursor-pointer flex items-center gap-1 ${
                      notesMode === 'write'
                        ? 'bg-[#E8EFE8] text-[#23392D]'
                        : 'text-[#5C6861] hover:text-[#19221C]'
                    }`}
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>Write</span>
                  </button>
                </div>
              </div>

              <div className="p-4 sm:p-5 min-h-[260px]">
                {notesMode === 'preview' ? (
                  <MarkdownRenderer
                    content={notes}
                    onContentChange={(updated) => handleNotesChange(updated)}
                  />
                ) : (
                  <textarea
                    value={notes}
                    onChange={(e) => handleNotesChange(e.target.value)}
                    placeholder="Jot down key takeaways, timestamps, code snippets, or resources using Markdown..."
                    rows={12}
                    className="w-full min-h-[240px] bg-transparent text-sm text-[#19221C] placeholder:text-[#8A968F]/70 border-none outline-none resize-y leading-relaxed font-sans"
                  />
                )}
              </div>
            </section>
          </div>
        </div>
      </div>

      {/* Edit Course Details Modal */}
      {showEditModal && (
        <CourseFormModal
          mode="edit"
          initialCourse={course}
          onClose={() => setShowEditModal(false)}
          onSubmitEdit={handleSaveDetails}
        />
      )}
    </div>
  )
}
