-- Technical review findings: one finding can point to several tender documents (e.g. an ARC and an STR drawing that do
-- not match), and Civil and General join the disciplines. Additive: source_document_id stays and holds the first document.

alter table public.tender_technical_items
  add column if not exists source_document_ids uuid[] not null default '{}';

update public.tender_technical_items
   set source_document_ids = array[source_document_id]
 where source_document_id is not null and source_document_ids = '{}';

comment on column public.tender_technical_items.source_document_ids is
  'Tender documents (qto_document_register) the finding comes from. Ids of deleted documents are ignored by the app.';

alter table public.tender_technical_items drop constraint if exists tender_technical_items_discipline_check;
alter table public.tender_technical_items add constraint tender_technical_items_discipline_check
  check (discipline in ('ARC', 'STR', 'MEP', 'BIM', 'CIV', 'GEN'));
