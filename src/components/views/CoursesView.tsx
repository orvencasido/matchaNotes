import React, { useState, useMemo, useEffect, useRef } from 'react'
import {
  GraduationCap,
  Plus,
  Search,
  X,
  ExternalLink,
  Pin,
  Clock,
  Calendar,
  BookOpen,
  CheckCircle2,
  Loader2,
  AlertCircle,
  ArrowUpRight,
} from 'lucide-react'
import { useCourses } from '@/hooks/useCourses'
import { useUI } from '@/hooks/useUI'
import { CourseFormModal } from '@/components/courses/CourseFormModal'
import { CourseDetailView } from '@/components/courses/CourseDetailView'
import {
  COURSE_STATUS_LABELS,
  normalizeCourseUrl,
  type Course,
  type CourseStatus,
  type CreateCourseInput,
} from '@/types/course'

type StatusFilter = 'all' | CourseStatus

const STATUS_FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
  { id: 'not_started', label: 'Not Started' },
  { id: 'paused', label: 'Paused' },
]

const getStatusBadgeClasses = (status: CourseStatus): string => {
  switch (status) {
    case 'completed':
      return 'bg-[#2D4739] text-[#FBFBF9]'
    case 'in_progress':
      return 'bg-[#E8EFE8] text-[#23392D]'
    case 'paused':
      return 'bg-amber-50 text-amber-800 border border-amber-200/80'
    case 'not_started':
    default:
      return 'bg-[#FBFBF9] text-[#5C6861] border border-[#E4E3DC]'
  }
}

const formatRelativeDate = (isoString: string): string => {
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

const formatTargetDate = (dateStr: string): string => {
  if (!dateStr) return ''
  try {
    const [year, month, day] = dateStr.split('-').map(Number)
    const d = new Date(year, month - 1, day)
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  } catch {
    return dateStr
  }
}

export const CoursesView: React.FC = () => {
  const { coursesResetTrigger } = useUI()
  const {
    courses,
    isLoading,
    error,
    saveStatus,
    createCourse,
    updateCourse,
    saveCourseDebounced,
    flushPendingSave,
    deleteCourse,
    togglePin,
  } = useCourses()

  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [searchQuery, setSearchQuery] = useState('')
  const [showAddModal, setShowAddModal] = useState(false)

  const lastResetRef = useRef(coursesResetTrigger)

  // Return to dashboard when "Course Tracker" nav item is clicked
  useEffect(() => {
    if (coursesResetTrigger > lastResetRef.current) {
      lastResetRef.current = coursesResetTrigger
      if (selectedCourseId) {
        flushPendingSave().finally(() => {
          setSelectedCourseId(null)
        })
      }
    }
  }, [coursesResetTrigger, selectedCourseId, flushPendingSave])

  const selectedCourse = useMemo(() => {
    if (!selectedCourseId) return null
    return courses.find((c) => c.id === selectedCourseId) || null
  }, [courses, selectedCourseId])

  // Dashboard metrics
  const stats = useMemo(() => {
    const total = courses.length
    const inProgress = courses.filter((c) => c.status === 'in_progress').length
    const completed = courses.filter((c) => c.status === 'completed').length
    const avgProgress =
      total > 0
        ? Math.round(
            courses.reduce((sum, c) => sum + c.progress, 0) / total
          )
        : 0
    return { total, inProgress, completed, avgProgress }
  }, [courses])

  // Filtered courses
  const filteredCourses = useMemo(() => {
    return courses.filter((course) => {
      if (statusFilter !== 'all' && course.status !== statusFilter) {
        return false
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchesTitle = course.title.toLowerCase().includes(q)
        const matchesPlatform = course.platform.toLowerCase().includes(q)
        const matchesTopic = course.topic.toLowerCase().includes(q)
        const matchesInstructor = course.instructor.toLowerCase().includes(q)

        if (
          !matchesTitle &&
          !matchesPlatform &&
          !matchesTopic &&
          !matchesInstructor
        ) {
          return false
        }
      }

      return true
    })
  }, [courses, statusFilter, searchQuery])

  const handleCreateCourse = async (input: CreateCourseInput) => {
    const created = await createCourse(input)
    if (created) {
      setSelectedCourseId(created.id)
    }
  }

  const handleSelectCourse = async (course: Course) => {
    await flushPendingSave()
    setSelectedCourseId(course.id)
  }

  const handleBackToDashboard = async () => {
    await flushPendingSave()
    setSelectedCourseId(null)
  }

  const handleDeleteCourse = async (id: string) => {
    const success = await deleteCourse(id)
    if (success && selectedCourseId === id) {
      setSelectedCourseId(null)
    }
    return success
  }

  // Full-screen Course Detail View
  if (selectedCourse) {
    return (
      <CourseDetailView
        key={selectedCourse.id}
        course={selectedCourse}
        saveStatus={saveStatus}
        onUpdateImmediate={updateCourse}
        onSaveDebounced={saveCourseDebounced}
        onTogglePin={togglePin}
        onDelete={handleDeleteCourse}
        onBack={handleBackToDashboard}
      />
    )
  }

  // Course Tracker Main Dashboard
  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-8 lg:px-10 pt-[max(1.5rem,calc(1.5rem+env(safe-area-inset-top,0px)))] sm:pt-8 lg:pt-10 pb-8 space-y-6">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#E4E3DC] pb-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[#19221C] tracking-tight">
            Course Tracker
          </h1>
          <p className="text-xs text-[#5C6861] mt-0.5 font-medium">
            {stats.total} {stats.total === 1 ? 'course' : 'courses'} ·{' '}
            {stats.inProgress} in progress · {stats.completed} completed
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2D4739] hover:bg-[#23392D] text-[#FBFBF9] text-xs font-medium transition cursor-pointer self-start sm:self-auto shadow-xs active:scale-95"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Course</span>
        </button>
      </div>

      {/* Overview Stats Strip */}
      {stats.total > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="rounded-2xl bg-[#F4F3EE]/70 border border-[#E4E3DC] p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-[#5C6861]">
                In Progress
              </p>
              <p className="text-2xl font-bold text-[#19221C] mt-0.5 font-mono">
                {stats.inProgress}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#E8EFE8] text-[#2D4739] flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
          </div>

          <div className="rounded-2xl bg-[#F4F3EE]/70 border border-[#E4E3DC] p-4 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-medium text-[#5C6861]">
                Completed
              </p>
              <p className="text-2xl font-bold text-[#19221C] mt-0.5 font-mono">
                {stats.completed}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-[#E8EFE8] text-[#2D4739] flex items-center justify-center">
              <CheckCircle2 className="w-5 h-5" />
            </div>
          </div>

          <div className="rounded-2xl bg-[#F4F3EE]/70 border border-[#E4E3DC] p-4 flex flex-col justify-between gap-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-medium text-[#5C6861]">
                Overall Progress
              </p>
              <span className="text-sm font-bold text-[#2D4739] font-mono">
                {stats.avgProgress}%
              </span>
            </div>
            <div className="h-2 w-full rounded-full bg-[#E8EFE8] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#2D4739] transition-all duration-300"
                style={{ width: `${stats.avgProgress}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Filter Pills + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
          {STATUS_FILTERS.map((filter) => {
            const active = statusFilter === filter.id
            return (
              <button
                key={filter.id}
                type="button"
                onClick={() => setStatusFilter(filter.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium transition cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[#2D4739] text-[#FBFBF9] shadow-xs'
                    : 'bg-[#F4F3EE] hover:bg-[#ECEAE3] text-[#5C6861] hover:text-[#19221C] border border-[#E4E3DC]'
                }`}
              >
                {filter.label}
              </button>
            )
          })}
        </div>

        <div className="relative flex items-center w-full md:w-64">
          <Search className="w-3.5 h-3.5 text-[#5C6861] absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search courses..."
            className="w-full pl-8.5 pr-8 py-1.5 text-xs bg-[#F4F3EE] focus:bg-[#FBFBF9] text-[#19221C] placeholder:text-[#8A968F] rounded-lg border border-[#E4E3DC] focus:border-[#2D4739] focus:ring-1 focus:ring-[#2D4739]/25 outline-none transition"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 p-0.5 text-[#5C6861] hover:text-[#19221C] rounded cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Error banner */}
      {error && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="truncate">{error}</span>
        </div>
      )}

      {/* Courses Grid / Loading / Empty State */}
      {isLoading && courses.length === 0 ? (
        <div className="py-24 flex flex-col items-center justify-center text-xs text-[#5C6861] gap-2.5">
          <Loader2 className="w-5 h-5 animate-spin text-[#2D4739]" />
          <span>Loading your courses...</span>
        </div>
      ) : filteredCourses.length === 0 ? (
        <div className="py-20 flex flex-col items-center justify-center text-center text-[#5C6861] rounded-2xl border border-dashed border-[#E4E3DC] bg-[#F4F3EE]/30 px-6">
          <div className="w-12 h-12 rounded-2xl bg-[#E8EFE8] flex items-center justify-center text-[#2D4739] mb-3">
            <GraduationCap className="w-6 h-6" />
          </div>
          <h3 className="font-semibold text-sm text-[#19221C]">
            {courses.length === 0
              ? 'No courses tracked yet'
              : 'No matching courses'}
          </h3>
          <p className="text-xs text-[#5C6861] mt-1 max-w-xs">
            {courses.length === 0
              ? 'Add the courses you are taking with direct links, lesson checklists, and progress bars.'
              : 'Try adjusting your search or switching status filters.'}
          </p>
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#2D4739] hover:bg-[#23392D] text-[#FBFBF9] text-xs font-medium transition shadow-xs active:scale-95 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Course</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCourses.map((course) => {
            const normalizedUrl = normalizeCourseUrl(course.url)
            const completedLessons = course.lessons.filter(
              (l) => l.completed
            ).length

            return (
              <div
                key={course.id}
                role="button"
                tabIndex={0}
                onClick={() => handleSelectCourse(course)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    handleSelectCourse(course)
                  }
                }}
                className={`group rounded-2xl p-5 border transition-all duration-150 cursor-pointer flex flex-col justify-between min-h-[208px] active:scale-[0.99] ${
                  course.is_pinned
                    ? 'border-[#4E6E58]/30 bg-[#E8EFE8]/30 hover:bg-[#E8EFE8]/55 hover:border-[#4E6E58]/50 shadow-[0_1px_2px_rgba(25,34,28,0.03)] hover:shadow-[0_6px_18px_rgba(45,71,57,0.08)]'
                    : 'border-[#E4E3DC] bg-[#F4F3EE]/55 hover:bg-[#F4F3EE] hover:border-[#4E6E58]/40 shadow-[0_1px_2px_rgba(25,34,28,0.03)] hover:shadow-[0_6px_18px_rgba(45,71,57,0.07)]'
                }`}
              >
                {/* Top: Badges, Status & Quick Course Link */}
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${getStatusBadgeClasses(
                          course.status
                        )}`}
                      >
                        {COURSE_STATUS_LABELS[course.status]}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-[#FBFBF9] border border-[#E4E3DC] text-[#5C6861] text-[10px] font-medium">
                        {course.topic}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0 -mr-1 -mt-0.5">
                      {course.is_pinned && (
                        <span className="p-1 text-[#4E6E58]" title="Pinned">
                          <Pin className="w-3.5 h-3.5 fill-[#4E6E58]" />
                        </span>
                      )}
                      {normalizedUrl && (
                        <a
                          href={normalizedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          title="Open course link"
                          className="p-1.5 rounded-lg text-[#5C6861] hover:text-[#2D4739] hover:bg-[#E8EFE8] transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* Course Title & Platform / Instructor */}
                  <div>
                    <h3 className="font-semibold text-sm sm:text-[15px] text-[#19221C] group-hover:text-[#2D4739] leading-snug line-clamp-2 transition-colors">
                      {course.title}
                    </h3>
                    {(course.platform || course.instructor) && (
                      <p className="text-[11px] text-[#5C6861] mt-1 truncate">
                        {[course.platform, course.instructor]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}
                  </div>
                </div>

                {/* Bottom: Progress Bar & Footer Meta */}
                <div className="mt-5 space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-[#5C6861]">
                        {course.lessons.length > 0
                          ? `${completedLessons}/${course.lessons.length} lessons`
                          : 'Progress'}
                      </span>
                      <span className="font-mono font-semibold text-[#2D4739]">
                        {course.progress}%
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-[#E8EFE8] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#2D4739] transition-all duration-300"
                        style={{ width: `${course.progress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2.5 border-t border-[#E4E3DC]/80 text-[10px] text-[#8A968F]">
                    {course.targetDate ? (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-2.5 h-2.5" />
                        Target {formatTargetDate(course.targetDate)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-2.5 h-2.5" />
                        {formatRelativeDate(course.updated_at)}
                      </span>
                    )}

                    <span className="inline-flex items-center gap-0.5 font-medium text-[#4E6E58] group-hover:text-[#2D4739] transition-colors">
                      <span>Details</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Add Course Modal */}
      {showAddModal && (
        <CourseFormModal
          mode="create"
          onClose={() => setShowAddModal(false)}
          onSubmitCreate={handleCreateCourse}
        />
      )}
    </div>
  )
}
