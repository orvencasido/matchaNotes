-- Migration: 20261004000003_daily_tracker_groups.sql
-- Description: Custom flexible groups for Daily Tracker routines/tasks
-- Tables: daily_task_groups + group_id column on daily_tasks

-- ---------------------------------------------------------------------------
-- 1. Table: daily_task_groups
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.daily_task_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Trigger for daily_task_groups.updated_at
DROP TRIGGER IF EXISTS set_daily_task_groups_updated_at ON public.daily_task_groups;
CREATE TRIGGER set_daily_task_groups_updated_at
  BEFORE UPDATE ON public.daily_task_groups
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_updated_at();

-- Enable RLS
ALTER TABLE public.daily_task_groups ENABLE ROW LEVEL SECURITY;

-- Policies for daily_task_groups
DROP POLICY IF EXISTS "Users can select own daily task groups" ON public.daily_task_groups;
CREATE POLICY "Users can select own daily task groups"
  ON public.daily_task_groups FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can insert own daily task groups" ON public.daily_task_groups;
CREATE POLICY "Users can insert own daily task groups"
  ON public.daily_task_groups FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own daily task groups" ON public.daily_task_groups;
CREATE POLICY "Users can update own daily task groups"
  ON public.daily_task_groups FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own daily task groups" ON public.daily_task_groups;
CREATE POLICY "Users can delete own daily task groups"
  ON public.daily_task_groups FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Indexes for daily_task_groups
CREATE INDEX IF NOT EXISTS idx_daily_task_groups_user_id ON public.daily_task_groups(user_id);

-- ---------------------------------------------------------------------------
-- 2. Link daily_tasks.group_id -> daily_task_groups.id (ON DELETE SET NULL)
-- ---------------------------------------------------------------------------
ALTER TABLE public.daily_tasks
  ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES public.daily_task_groups(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_daily_tasks_group_id ON public.daily_tasks(user_id, group_id);
