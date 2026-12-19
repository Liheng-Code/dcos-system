-- Tender document register: the person on the client's side who sent the document ("source" stays the channel,
-- such as client email or client portal). Additive: one optional column.

alter table public.qto_document_register add column if not exists received_from text;

comment on column public.qto_document_register.received_from is 'Who at the client (or consultant) sent the document.';

notify pgrst, 'reload schema';
