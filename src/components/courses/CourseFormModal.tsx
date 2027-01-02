import React, { useState } from 'react'
import { createPortal } from 'react-dom'
import { X, Link2, GraduationCap, Calendar, User, BookOpen, Loader2 } from 'lucide-react'
import { useLockBodyScroll } from '@/hooks/useLockBodyScroll'
import {
  COURSE_PLATFORMS,
  COURSE_STATUS_LABELS,
  COURSE_TOPICS,
  type Course,
  type CourseLesson,
  type CourseStatus,
  type CreateCourseInput,
  type UpdateCourseInput,
} from '@/types/course'

interface CourseFormModalProps {
  mode: 'create' | 'edit'
  initialCourse?: Course
  onClose: () => void
  onSubmitCreate?: (input: CreateCourseInput) => Promise<void>
  onSubmitEdit?: (updates: UpdateCourseInput) => Promise<void>
}

const STATUSES: CourseStatus[] = ['in_progress', 'not_started', 'paused', 'completed']

export const CourseFormModal: React.FC<CourseFormModalProps> = ({
  mode,
  initialCourse,
  onClose,
  onSubmitCreate,
  onSubmitEdit,
}) => {
  const [title, setTitle] = useState(initialCourse?.title || '')
  const [url, setUrl] = useState(initialCourse?.url || '')
  const [platform, setPlatform] = useState(initialCourse?.platform || '')
  const [instructor, setInstructor] = useState(initialCourse?.instructor || '')
  const [topic, setTopic] = useState(initialCourse?.topic || 'Frontend')
  const [status, setStatus] = useState<CourseStatus>(
    initialCourse?.status || 'in_progress'
  )
  const [targetDate, setTargetDate] = useState(initialCourse?.targetDate || '')
  const [syllabusText, setSyllabusText] = useState('')
  const [isSaving, setIsSaving] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim() || isSaving) return

    setIsSaving(true)
    try {
      if (mode === 'create' && onSubmitCreate) {
        const lessons: CourseLesson[] = syllabusText
          .split('\n')
          .map((line) => line.replace(/^[-*•]\s*/, '').trim())
          .filter(Boolean)
          .map((lessonTitle, idx) => ({
            id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
            title: lessonTitle,
            completed: false,
          }))

        await onSubmitCreate({
          title: title.trim(),
          url: url.trim(),
          platform: platform.trim(),
          instructor: instructor.trim(),
          topic,
          status,
          targetDate,
          lessons,
        })
      } else if (mode === 'edit' && onSubmitEdit) {
        await onSubmitEdit({
          title: title.trim(),
          url: url.trim(),
          platform: platform.trim(),
          instructor: instructor.trim(),
          topic,
          status,
          targetDate,
        })
      }
      onClose()
    } finally {
      setIsSaving(false)
    }
  }

  useLockBodyScroll(true)

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] bg-[#19221C]/40 backdrop-blur-xs overscroll-none touch-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[82dvh] sm:max-h-[86dvh] overflow-hidden flex flex-col rounded-2xl bg-[#FBFBF9] border border-[#E4E3DC] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="shrink-0 flex items-center justify-between px-5 py-3.5 border-b border-[#E4E3DC] bg-[#FBFBF9]">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#E8EFE8] text-[#2D4739] flex items-center justify-center">
              <GraduationCap className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-semibold text-[#19221C]">
              {mode === 'create' ? 'Add New Course' : 'Edit Course Details'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-[#5C6861] hover:text-[#19221C] hover:bg-[#F4F3EE] transition cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form with scrollable body and pinned footer */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y momentum-scroll p-5 space-y-4">
          {/* Course Title */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#19221C]">
              Course Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Full-Stack TypeScript & System Design"
              className="w-full px-3.5 py-2.5 text-sm bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] focus:ring-1 focus:ring-[#2D4739]/25 outline-none transition"
            />
          </div>

          {/* Course Access Link */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#19221C]">
              Course Link
            </label>
            <div className="relative flex items-center">
              <Link2 className="w-4 h-4 text-[#5C6861] absolute left-3 pointer-events-none" />
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://udemy.com/course/... or YouTube playlist URL"
                className="w-full pl-9 pr-3.5 py-2.5 text-sm bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] focus:ring-1 focus:ring-[#2D4739]/25 outline-none transition"
              />
            </div>
          </div>

          {/* Platform */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#19221C]">
              Platform
            </label>
            <input
              type="text"
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              placeholder="Udemy, Coursera, YouTube..."
              className="w-full px-3.5 py-2 text-sm bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] focus:ring-1 focus:ring-[#2D4739]/25 outline-none transition"
            />
            <div className="flex flex-wrap gap-1.5 pt-1">
              {COURSE_PLATFORMS.map((p) => {
                const active = platform.toLowerCase() === p.toLowerCase()
                return (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPlatform(p)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? 'bg-[#2D4739] text-[#FBFBF9]'
                        : 'bg-[#F4F3EE] hover:bg-[#ECEAE3] text-[#5C6861] border border-[#E4E3DC]'
                    }`}
                  >
                    {p}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Topic */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#19221C]">
              Topic
            </label>
            <div className="flex flex-wrap gap-1.5">
              {COURSE_TOPICS.map((t) => {
                const active = topic === t
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTopic(t)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-medium transition cursor-pointer ${
                      active
                        ? 'bg-[#2D4739] text-[#FBFBF9]'
                        : 'bg-[#F4F3EE] hover:bg-[#ECEAE3] text-[#5C6861] border border-[#E4E3DC]'
                    }`}
                  >
                    {t}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Status */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#19221C]">
              Status
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {STATUSES.map((s) => {
                const active = status === s
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatus(s)}
                    className={`px-2.5 py-2 rounded-xl text-xs font-medium transition cursor-pointer border ${
                      active
                        ? 'bg-[#E8EFE8] border-[#2D4739]/40 text-[#23392D]'
                        : 'bg-[#F4F3EE]/70 hover:bg-[#F4F3EE] border-[#E4E3DC] text-[#5C6861]'
                    }`}
                  >
                    {COURSE_STATUS_LABELS[s]}
                  </button>
                )
              })}
            </div>
          </div>

          {/* Instructor & Target Date */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="flex items-center gap-1 text-xs font-medium text-[#19221C]">
                <User className="w-3 h-3 text-[#5C6861]" />
                Instructor
              </label>
              <input
                type="text"
                value={instructor}
                onChange={(e) => setInstructor(e.target.value)}
                placeholder="Optional"
                className="w-full px-3 py-2 text-sm bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] outline-none transition"
              />
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-1 text-xs font-medium text-[#19221C]">
                <Calendar className="w-3 h-3 text-[#5C6861]" />
                Target Date
              </label>
              <input
                type="date"
                value={targetDate}
                onChange={(e) => setTargetDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] outline-none transition"
              />
            </div>
          </div>

          {/* Optional Initial Modules / Lessons on create */}
          {mode === 'create' && (
            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-medium text-[#19221C]">
                <BookOpen className="w-3.5 h-3.5 text-[#5C6861]" />
                Modules / Lessons (optional, one per line)
              </label>
              <textarea
                rows={3}
                value={syllabusText}
                onChange={(e) => setSyllabusText(e.target.value)}
                placeholder={'Module 1: Foundations\nModule 2: State & Architecture\nModule 3: Capstone Project'}
                className="w-full px-3.5 py-2.5 text-xs bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-xl border border-[#E4E3DC] focus:border-[#2D4739] outline-none resize-none leading-relaxed transition"
              />
            </div>
          )}
          </div>

          {/* Pinned Footer Actions */}
          <div className="shrink-0 flex items-center justify-end gap-2 px-5 py-3.5 border-t border-[#E4E3DC] bg-[#FBFBF9]">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-medium text-[#5C6861] hover:text-[#19221C] hover:bg-[#F4F3EE] transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!title.trim() || isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2D4739] hover:bg-[#23392D] disabled:opacity-50 text-[#FBFBF9] text-xs font-medium transition shadow-xs active:scale-95 cursor-pointer"
            >
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{mode === 'create' ? 'Add Course' : 'Save Changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  )
}
