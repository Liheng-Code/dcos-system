-- Marks calendar exceptions that were imported from HR's company holiday list (leave_public_holidays),
-- so a later import may rename or remove them. NULL = added by hand in the calendar; imports never touch those.

ALTER TABLE public.plan_calendar_exceptions
  ADD COLUMN IF NOT EXISTS source TEXT
  CONSTRAINT plan_calendar_exceptions_source_check CHECK (source IN ('company'));
