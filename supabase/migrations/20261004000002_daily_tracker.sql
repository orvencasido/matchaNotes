-- Migration: 20261004000002_daily_tracker.sql
-- Description: Daily Tracker (Self-Improvement) tables, RLS policies, and indexes
-- Tables: daily_tasks, daily_task_logs

-- ---------------------------------------------------------------------------
-- 1. Table: daily_tasks
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL,
  notes text NOT NULL DEFAULT '',
  schedule_type text NOT NULL DEFAULT 'daily'
    CHECK (schedule_type IN ('daily', 'weekdays', 'dates', 'single')),
  days_of_week integer[] NOT NULL DEFAULT '{}',
  specific_dates text[] NOT NULL DEFAULT '{}',
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_until date,
  excluded_dates text[] NOT NULL DEFAULT '{}',
  sort_order integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Trigger for daily_tasks.updated_at
DROP TRIGGER IF EXISTS set_daily_tasks_updated_at ON public.daily_tasks;
CREATE TRIGGER set_daily_tasks_updated_at
  BEFORE UPDATE ON public.daily_tasks
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Enable RLS
ALTER TABLE public.daily_tasks ENABLE ROW LEVEL SECURITY;

-- Policies for daily_tasks
DROP POLICY IF EXISTS "Users can select own daily tasks" ON public.daily_tasks;
CREATE POLICY "Users can select own daily tasks"
  ON public.daily_tasks FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own daily tasks" ON public.daily_tasks;
CREATE POLICY "Users can insert own daily tasks"
  ON public.daily_tasks FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own daily tasks" ON public.daily_tasks;
CREATE POLICY "Users can update own daily tasks"
  ON public.daily_tasks FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own daily tasks" ON public.daily_tasks;
CREATE POLICY "Users can delete own daily tasks"
  ON public.daily_tasks FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Indexes for daily_tasks
CREATE INDEX IF NOT EXISTS idx_daily_tasks_user_id ON public.daily_tasks(user_id);
CREATE INDEX IF NOT EXISTS idx_daily_tasks_user_effective ON public.daily_tasks(user_id, effective_from, effective_until);

-- ---------------------------------------------------------------------------
-- 2. Table: daily_task_logs
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_task_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  task_id uuid NOT NULL REFERENCES public.daily_tasks(id) ON DELETE CASCADE,
  log_date date NOT NULL,
  completed boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT daily_task_logs_user_task_date_unique UNIQUE (user_id, task_id, log_date)
);

-- Trigger for daily_task_logs.updated_at
DROP TRIGGER IF EXISTS set_daily_task_logs_updated_at ON public.daily_task_logs;
CREATE TRIGGER set_daily_task_logs_updated_at
  BEFORE UPDATE ON public.daily_task_logs
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Enable RLS
ALTER TABLE public.daily_task_logs ENABLE ROW LEVEL SECURITY;

-- Policies for daily_task_logs
DROP POLICY IF EXISTS "Users can select own daily task logs" ON public.daily_task_logs;
CREATE POLICY "Users can select own daily task logs"
  ON public.daily_task_logs FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own daily task logs" ON public.daily_task_logs;
CREATE POLICY "Users can insert own daily task logs"
  ON public.daily_task_logs FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own daily task logs" ON public.daily_task_logs;
CREATE POLICY "Users can update own daily task logs"
  ON public.daily_task_logs FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own daily task logs" ON public.daily_task_logs;
CREATE POLICY "Users can delete own daily task logs"
  ON public.daily_task_logs FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Indexes for daily_task_logs
CREATE INDEX IF NOT EXISTS idx_daily_task_logs_user_date ON public.daily_task_logs(user_id, log_date);
CREATE INDEX IF NOT EXISTS idx_daily_task_logs_task_id ON public.daily_task_logs(task_id);
