-- Tender workstream registers: one reference number per tender.
--
-- The QS tender pages and the project workspace's pre-contract sections now
-- save through one service (apps/web/lib/qs/tender-workstream-service.ts),
-- which checks these rules before insert. These indexes are the database
-- backstop for the same rules. Comparison is trimmed and case-insensitive,
-- matching normaliseRef() in that service.
--
-- Additive only. Checked on local data before writing: no existing duplicates.

create unique index if not exists uq_tender_risk_items_tender_risk_no
  on public.tender_risk_items (tender_id, upper(btrim(risk_no)));

create unique index if not exists uq_tender_addenda_tender_addendum_no
  on public.tender_addenda (tender_id, upper(btrim(addendum_no)));

-- One entry per document number and revision; a new revision is a new entry.
create unique index if not exists uq_qto_document_register_tender_doc_rev
  on public.qto_document_register (tender_id, upper(btrim(document_no)), upper(coalesce(btrim(revision), '')));
