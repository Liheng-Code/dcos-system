-- Consolidate Discipline Codes into discipline_master as the single source of truth.
-- Preserves all existing discipline_master rows and adds missing engineering/general
-- codes previously seeded only in discipline_codes.

insert into public.discipline_master (discipline_code, discipline_name, sequence_no) values
  ('MEC', 'Mechanical', 13),
  ('ELE', 'Electrical', 14),
  ('PLB', 'Plumbing', 15),
  ('FFG', 'Fire Fighting', 16),
  ('CIV', 'Civil / Geotechnical', 17),
  ('CVL', 'Civil', 18),
  ('GEO', 'Geotechnical', 19),
  ('GEN', 'General', 20)
on conflict (discipline_code) do nothing;
