-- ADR-QS-001 D1: procurement_suppliers is the party master for suppliers and
-- subcontractors; the QS Cost & Rate Library registry (dwl_suppliers) links to it.
--
-- Until now the two registries had no link, so one company could be entered twice
-- (QS Supplier Master / Subcontractor Rates vs Procurement / Subcon Mgmt). This adds
-- the link and a review view of likely matches. Existing ids and foreign keys are
-- untouched (ADR-MDM-001); it folds into the company-wide party master later.
--
-- Additive only: a nullable column, an index, two views (one recreated with the
-- new column appended at the end).

alter table public.dwl_suppliers
  add column if not exists procurement_supplier_id uuid
    references public.procurement_suppliers(id) on delete set null;

create index if not exists idx_dwl_suppliers_procurement_supplier
  on public.dwl_suppliers(procurement_supplier_id);

comment on column public.dwl_suppliers.procurement_supplier_id is
  'ADR-QS-001 D1: the Procurement supplier (party master) this QS supplier/subcontractor is.';

-- The QS supplier view, with the link appended (create or replace allows new trailing columns).
create or replace view public.dwl_v_suppliers
with (security_invoker = true) as
 select s.id as supplier_id,
    s.tenant_id,
    s.name,
    s.contact,
    s.rating,
    s.is_active,
    s.created_at,
    sp.vendor_kind,
    sp.supplier_code,
    sp.trading_name,
    sp.supplier_type,
    sp.contact_person,
    sp."position",
    sp.phone,
    sp.email,
    sp.address,
    sp.country,
    sp.province_city,
    sp.website,
    sp.product_categories,
    sp.payment_terms,
    sp.delivery_terms,
    sp.credit_terms,
    sp.lead_time_days,
    sp.moq,
    sp.overall_rating,
    sp.reliability_rating,
    sp.quality_rating,
    sp.price_competitiveness,
    sp.lifecycle_status,
    sp.notes,
    sp.updated_at,
    ( select count(*) as count
        from public.dwl_supplier_materials sm
       where sm.supplier_id = s.id and sm.is_active) as materials_linked,
    s.procurement_supplier_id
   from public.dwl_suppliers s
     left join public.dwl_supplier_profiles sp on sp.supplier_id = s.id;

-- Unlinked QS suppliers that look like a Procurement supplier, for QS to review and link.
-- Matches on the normalised name, or on email.
create or replace view public.dwl_v_supplier_link_candidates
with (security_invoker = true) as
 select s.id as supplier_id,
    s.name as qs_name,
    sp.vendor_kind,
    p.id as procurement_supplier_id,
    p.supplier_code as procurement_code,
    p.supplier_name as procurement_name,
    case
      when lower(btrim(p.supplier_name)) = lower(btrim(s.name)) then 'name'
      else 'email'
    end as match_basis
   from public.dwl_suppliers s
     left join public.dwl_supplier_profiles sp on sp.supplier_id = s.id
     join public.procurement_suppliers p
       on lower(btrim(p.supplier_name)) = lower(btrim(s.name))
       or (sp.email is not null and p.email is not null and lower(btrim(p.email)) = lower(btrim(sp.email)))
  where s.procurement_supplier_id is null;

comment on view public.dwl_v_supplier_link_candidates is
  'ADR-QS-001 D1: unlinked QS suppliers with a likely Procurement supplier match (name or email).';
