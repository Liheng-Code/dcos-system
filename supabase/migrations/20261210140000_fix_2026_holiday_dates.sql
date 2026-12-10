-- The 2026 seed (20260529000046) put two Cambodian holidays on the wrong dates:
--   Victory Day over Genocide  16 Feb -> 7 Jan
--   International Labor Day    17 Feb -> 1 May
-- Only rows still on the seeded date are moved, so a correction HR already made is left alone.
-- Leave days already counted on past requests are not recalculated.

UPDATE public.leave_public_holidays AS h
SET holiday_date = fix.right_date, updated_at = NOW()
FROM (VALUES
  ('Victory Day over Genocide', DATE '2026-02-16', DATE '2026-01-07'),
  ('International Labor Day',   DATE '2026-02-17', DATE '2026-05-01')
) AS fix(name, wrong_date, right_date)
WHERE h.holiday_name = fix.name
  AND h.holiday_date = fix.wrong_date
  AND NOT EXISTS (
    SELECT 1 FROM public.leave_public_holidays x
    WHERE x.holiday_date = fix.right_date AND x.is_active
  );

-- Where HR had already added the right date by hand, retire the wrong row instead.
UPDATE public.leave_public_holidays
SET is_active = FALSE, updated_at = NOW()
WHERE is_active
  AND (holiday_name, holiday_date) IN (
    ('Victory Day over Genocide', DATE '2026-02-16'),
    ('International Labor Day',   DATE '2026-02-17')
  );
