export type TrackerScheduleType = 'daily' | 'weekdays' | 'dates' | 'single'

export interface DailyTaskGroup {
  id: string
  user_id: string
  name: string
  sort_order: number | null
  created_at: string
  updated_at: string
}

export interface DailyTask {
  id: string
  user_id: string
  group_id: string | null
  title: string
  notes: string
  schedule_type: TrackerScheduleType
  days_of_week: number[] // 0 = Sun .. 6 = Sat
  specific_dates: string[] // YYYY-MM-DD
  effective_from: string // YYYY-MM-DD
  effective_until: string | null // YYYY-MM-DD | null
  excluded_dates: string[] // YYYY-MM-DD
  sort_order: number | null
  created_at: string
  updated_at: string
}

export interface DailyTaskLog {
  id: string
  user_id: string
  task_id: string
  log_date: string // YYYY-MM-DD
  completed: boolean
  created_at: string
  updated_at: string
}

export interface DailyTaskInput {
  title: string
  notes?: string
  group_id?: string | null
  schedule_type: TrackerScheduleType
  days_of_week?: number[]
  specific_dates?: string[]
  effective_from?: string
}

export type GroupFilterValue = 'all' | 'ungrouped' | string

export interface DaySummary {
  dateKey: string
  total: number
  completed: number
  percentage: number // 0..100
  level: 0 | 1 | 2 | 3 | 4 // 0 = none, 1 = 1-25%, 2 = 26-50%, 3 = 51-75%, 4 = 76-100%
}
