import * as z from 'zod/v4';

const country = z.string().regex(/^[A-Z]{2}$/u);
const text = max => z.string().min(1).max(max);
export const processingReference = z.object({id:z.string().uuid(),digest:z.string().regex(/^[0-9a-f]{64}$/u)}).strict();
export const deliveryChoice = z.object({recipient:z.enum(['buyer','named']),party:text(160),country,
  locations:z.array(country).min(1).max(8),confirmed:z.literal(true),agreement:processingReference.optional()}).strict()
  .describe('Required for every new draft identity, including company/private. Omit it for default: the recipient and countries the owner confirmed in the account apply, and other countries are refused with presentation_confirmation_required. Name the actual recipient and every access country. In every mode, party/country must match the buyer shown in report_options for the paid period. The accessing buyer remains the first recipient; a separate client belongs in the onward schedule. Outside the EEA provide an already accepted matching agreement; a matching business identity agreement is reused. Never infer consent from billing, branding or a country.');
const onwardContract = z.object({locale:z.enum(['de','en']),copy:text(160000),sha256:z.string().regex(/^[0-9a-f]{64}$/u),
  effective_date:z.string().regex(/^\d{4}-\d{2}-\d{2}$/u),reference:z.string().min(12).max(500),
  first_signer:z.string().min(3).max(200),second_signer:z.string().min(3).max(200),signature_evidence:z.string().min(30).max(4000),confirmed:z.literal(true)}).strict();
const onwardRecipient = z.object({party:text(160),address:text(360),country,locations:z.array(country).min(1).max(8),
  contact:z.email().max(254),role:z.enum(['controller','processor']),purpose:text(360),
  basis:z.enum(['eea','adequacy','dpf','executed_scc','approved_instrument']),reference:text(500),authorisation:text(500).optional(),controller:text(200).optional(),instruction:z.string().min(20).max(500).optional(),
  scope_evidence:text(800).optional(),jp_scope:z.boolean().optional(),ca_scope:z.enum(['pipeda','business_contacts','unknown']).optional(),
  dpf_id:z.string().regex(/^[1-9][0-9]{0,8}$/u).optional(),dpf_scope_reason:text(800).optional(),
  entity_type:z.enum(['private_company','sole_trader','public_body','other']).optional(),
  art3_establishment:z.boolean().optional(),art3_offering:z.boolean().optional(),art3_monitoring:z.boolean().optional(),
  scc_capable:z.boolean().optional(),no_conflict:z.boolean().optional(),au_activity:text(500).optional(),au_mandatory_use:z.boolean().optional(),
  contract:onwardContract.optional()}).strict();
export const processingFacts = z.object({
  scope:z.enum(['report','identity_and_report']).optional(),
  private_report:z.enum(['none','own','organization','subprocessor']).optional().describe('Optional actual minimal testmail annex. Requires its separately accepted category/role appendix and authenticated original source. own means the same private buyer, explicitly confirmed in the private service; never another recipient or new source permission.'),
  party:text(160),address:text(360),country,representative:text(100).optional(),capacity:text(100).optional(),contact:z.email().max(254),
  entity_type:z.enum(['private_company','sole_trader','public_body','natural_person','other']).optional(),activity:text(500).optional(),purpose:text(500).optional(),retention:text(360).optional(),authority_basis:text(200).optional(),
  role:z.enum(['controller','processor']).optional(),scan_role:z.enum(['controller','processor']).optional(),
  controller:text(200).optional(),controller_address:text(360).optional(),controller_country:country.optional(),controller_contact:z.email().max(254).optional(),
  instruction:text(500).optional(),controller_authorisation:text(500).optional(),
  chain_confirmed:z.literal(true).optional().describe('Standard route with role processor: the client permits further processors such as Wolf-Agents and the contract with it has equivalent data protection duties.'),
  locations:z.array(country).min(1).max(8),fields:z.array(z.enum(['name','csv_name','logo','address','contact','website','email','phone'])).max(8),
  private_use:z.boolean().optional(),hr_data:z.boolean().optional(),ordinary_data:z.literal(true).optional(),security:z.literal(true).optional(),authority:z.literal(true),
  art3_establishment:z.boolean().optional(),art3_offering:z.boolean().optional(),art3_monitoring:z.boolean().optional(),
  basis_preference:z.enum(['auto','dpf','scc']).optional(),dpf_id:z.string().regex(/^[1-9][0-9]{0,8}$/u).optional(),dpf_scope_reason:text(800).optional(),
  jp_scope:z.boolean().optional(),ca_scope:z.enum(['pipeda','business_contacts','unknown']).optional(),scc_capable:z.boolean().optional(),no_conflict:z.boolean().optional(),
  au_activity:text(500).optional(),au_mandatory_use:z.boolean().optional(),
  onward_exporter_authority:z.object({id:text(5),establishment_country:country,establishment_address:text(360),german_state:text(2).optional(),
    basis:z.enum(['single_establishment','main_establishment']),evidence:z.string().min(30).max(800),confirmed:z.literal(true)}).strict().optional(),
  onward:z.array(onwardRecipient).max(8).optional(),
}).strict().superRefine((value,ctx)=>{
  if (value.scope === 'report' ? value.fields.length !== 0 : value.fields.length === 0)
    ctx.addIssue({code:'custom',path:['fields'],message:'Report-only scope requires empty fields; identity scope requires its actual fields.'});
}).describe('Actual recipient facts, not a client-selected legal approval. The backend derives the route: every country in the EEA or CH/NZ without onward recipients, private annex or basis preference is the standard DPA route and needs only party, address, country, contact, locations, fields, authority and role (processor: controller, controller_country, chain_confirmed); every other case is the international route with the full SCC/DPF facts. scope=report with fields=[] covers public scan delivery without a DPA; omitted scope retains identity_and_report. Ordinary data only; identify the real controller chain and independent onward recipients. Do not invent facts or declarations.');
