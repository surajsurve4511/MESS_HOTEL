-- Migration: Add task_credits table
-- This table was referenced in tasks.js, workers.js, and menu.js but never created.
-- Run this against your Supabase database.

CREATE TABLE IF NOT EXISTS public.task_credits (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    worker_id UUID REFERENCES public.workers(id) ON DELETE CASCADE,
    task_id UUID REFERENCES public.tasks(id) ON DELETE CASCADE,
    credits INT DEFAULT 0,
    task_type VARCHAR(50),
    month DATE,
    earned_at TIMESTAMPTZ DEFAULT NOW()
);

-- Performance indexes
CREATE INDEX IF NOT EXISTS idx_task_credits_worker ON public.task_credits(worker_id);
CREATE INDEX IF NOT EXISTS idx_task_credits_month ON public.task_credits(month);
CREATE INDEX IF NOT EXISTS idx_task_credits_task ON public.task_credits(task_id);

-- Verify
SELECT 'task_credits table created successfully!' AS result;
