-- Construction-DCOS local seed.
-- This deployment starts clean: no staff list, no demo projects, no data from the dcos-system production clone.
-- Schema and generic reference data come from the shared migrations; company-specific master data is loaded here
-- so the development database (another company) is not changed.

-- WP2: the company record. Migrations create a placeholder company (code MCC); it becomes Construction-DCOS.
-- Legal name and VAT TIN are left empty for the owner to enter in Settings > Company Profile.
update public.companies
set name = 'Construction-DCOS',
    trading_name = 'Construction-DCOS',
    code = 'DCOS',
    document_prefix = 'OPC',
    project_code_prefix = 'DCOS',
    base_currency = 'USD',
    timezone = 'Asia/Phnom_Penh',
    description = null
where code = 'MCC'
  and not exists (select 1 from public.companies where code = 'DCOS');

-- WP3: the 15 approved departments (ADR-001 D3) and one head position each.
select public.seed_company_org(id) from public.companies where code = 'DCOS';

-- WP3: the generic departments created by the shared migrations are not part of the approved structure.
-- They are kept (never deleted) but set inactive.
update public.departments d
set is_active = false
from public.companies c
where c.code = 'DCOS' and d.company_id = c.id and d.mcodes = '{}' and d.is_active;

-- WP2: approved folders, project sections, document areas, types and statuses, and numbering rules
-- (OPC-MGT-STD-001 Rev 01). Runs after WP3 because folders and sections name their owning department.
select public.seed_company_reference(id) from public.companies where code = 'DCOS';
