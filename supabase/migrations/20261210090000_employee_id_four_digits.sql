-- New employee IDs use the company format EMP-YYYY-NNNN (numbering rule 'EMP-{NNNN}'),
-- not the 5 digits set by 20260624000023. Numbers above 9999 keep all their digits.
-- Existing IDs are not changed.
create or replace function public.fn_assign_employee_id()
returns trigger as $$
declare
  v_number text;
begin
  if (new.employee_id is null or new.employee_id = '') and new.join_date is not null then
    v_number := nextval('public.profiles_employee_id_seq')::text;
    new.employee_id := 'EMP-' || to_char(new.join_date, 'YYYY') || '-'
      || lpad(v_number, greatest(4, length(v_number)), '0');
  end if;
  return new;
end;
$$ language plpgsql;
