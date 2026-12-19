-- Tender document register: four more document types (construction program, structural calculation note, amendment of the
-- bidding document, amendment letter). Additive: the other types stay as they are.

alter table public.qto_document_register drop constraint if exists qto_document_register_document_type_check;
alter table public.qto_document_register add constraint qto_document_register_document_type_check
  check (document_type in ('dwg', 'pdf', 'xlsx', 'docx', 'specification', 'boq', 'tender_instruction', 'addendum',
                           'clarification', 'other', 'invitation_to_tender', 'employer_requirements',
                           'conditions_of_contract', 'schedule_of_rates', 'forms', 'site_information', 'geotechnical',
                           'appendix', 'construction_program', 'structural_calculation',
                           'bidding_amendment', 'amendment_letter'));
