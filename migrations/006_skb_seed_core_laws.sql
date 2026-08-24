-- ============================================================================
-- MAA-SKB V1.1 — seed population: the core empirical laws.
--
-- These are the Ehrenberg-Bass / MSI laws the Brain framework documents name
-- as "the complete empirical foundation — not a partial subset" (Mental
-- Availability brain, MA:4999). Every row is transcribed from those documents;
-- nothing here is invented. Confidence scores and authority scores are the
-- values stated in the source rule blocks.
--
-- Coverage matters operationally: the Phase 1 KCS gate scores a request
-- against this table. An empty SKB means KCS = 0 for every request, which
-- routes everything to the IKP. Seed before enabling enforcement.
-- ============================================================================

INSERT INTO public.knowledge_objects
  (knowledge_id, knowledge_type, canonical_name, parent_domain, objective,
   scientific_definition, primary_authority, maturity, evidence_strength,
   consensus, confidence_score, validation_state, industries, channels)
VALUES
 ('LAW-DJ-001','law','Double Jeopardy Law','brand_growth','brand_penetration',
  'Smaller brands have proportionally fewer buyers AND those buyers are slightly less loyal. Loyalty is a consequence of penetration, not a substitute for it.',
  'Ehrenberg-Bass','foundational','excellent','scientific_law',95,'approved','{}','{}'),

 ('LAW-DOP-001','law','Duplication of Purchase Law','brand_growth','brand_penetration',
  'Brands share customers with other brands in proportion to those brands' market share. Competitors are the whole category, not a narrow segment.',
  'Ehrenberg-Bass','foundational','excellent','scientific_law',93,'approved','{}','{}'),

 ('LAW-NBD-001','model','NBD-Dirichlet','brand_growth','brand_penetration',
  'Predicts category and brand buying behaviour from penetration and purchase frequency; used to benchmark whether observed performance matches the norm for a brand of that size.',
  'Ehrenberg-Bass','foundational','excellent','scientific_law',92,'approved','{}','{}'),

 ('LAW-PEN-001','law','Penetration Law','brand_growth','brand_penetration',
  'Brands grow primarily by acquiring new, light and non-buyers — not by deepening the purchase frequency of existing heavy buyers.',
  'Ehrenberg-Bass','foundational','excellent','scientific_law',94,'approved','{}','{}'),

 ('LAW-BM-001','law','Law of Buyer Moderation','brand_growth','brand_penetration',
  'Heavy buyers regress toward the category average over time; the light-buyer base is what sustains growth.',
  'Ehrenberg-Bass','foundational','strong','near_universal',88,'approved','{}','{}'),

 ('LAW-NM-001','law','Natural Monopoly Effect','brand_growth','brand_penetration',
  'Larger brands attract a disproportionate share of light category buyers.',
  'Ehrenberg-Bass','established','strong','near_universal',87,'approved','{}','{}'),

 ('LAW-BUP-001','law','Brand User Profile Similarity','brand_growth','competitive_differentiation',
  'Competing brands in a category have near-identical user profiles; demographic targeting rarely differentiates.',
  'Ehrenberg-Bass','established','strong','near_universal',86,'approved','{}','{}'),

 ('LAW-MA-001','law','Mental Availability Law','brand_growth','mental_availability',
  'Brand growth requires being easy to think of in buying situations — breadth of Category Entry Point coverage, reinforced by consistent Distinctive Brand Assets.',
  'MSI','foundational','excellent','scientific_law',93,'approved','{}','{}'),

 ('LAW-PA-001','law','Physical Availability Law','brand_growth','physical_availability',
  'Brand growth requires being easy to buy — distribution coverage, channel presence consistency and range availability.',
  'Ehrenberg-Bass','foundational','excellent','scientific_law',93,'approved','{}','{}'),

 ('FW-CEP-001','framework','Category Entry Points (CEPs)','mental_availability','mental_availability',
  'The mental cues and buying situations that trigger category consideration. Coverage across varied CEPs, not repetition of one, builds mental availability.',
  'Ehrenberg-Bass','foundational','excellent','near_universal',91,'approved','{}','{}'),

 ('FW-DBA-001','framework','Distinctive Brand Assets (DBAs)','mental_availability','mental_availability',
  'Non-verbal brand identifiers (colour, character, shape, sound) that trigger brand recall. Measured by fame and uniqueness; consistency is a prerequisite for media investment.',
  'Ehrenberg-Bass','foundational','excellent','near_universal',92,'approved','{}','{}'),

 ('FW-ESOV-001','framework','Excess Share of Voice (ESOV)','roi','roi',
  'ESOV = Share of Voice minus Share of Market. Sustained positive ESOV correlates with future market-share growth.',
  'MSI','established','strong','strong',85,'approved','{}','{}'),

 ('FW-LS-001','framework','Long/Short Balance (Binet & Field)','roi','roi',
  'Effective budgets allocate roughly 40-60% to brand building versus performance activation; the exact split varies by category and margin.',
  'MSI','established','strong','strong',84,'approved','{}','{}'),

 ('FW-SOS-001','framework','Share of Search','mental_availability','mental_availability',
  'Share of category search interest acts as a leading indicator of mental availability and future market share.',
  'MSI','established','moderate','strong',80,'approved','{}','{}')
ON CONFLICT (knowledge_id) DO NOTHING;


INSERT INTO public.decision_rules
  (rule_id, objective, rule_category, rule_priority, trigger_condition,
   conditions_if, exceptions, actions_then, confidence, scientific_authority,
   authority_score, validation_state)
VALUES
 ('RULE-PEN-001','brand_penetration','strategic','critical','media plan review',
  'Reach is concentrated on existing heavy buyers (top decile of purchase frequency) AND light/non-buyer reach share is below the category benchmark',
  'Explicit short-term defensive retention brief with a stated trade-off',
  'Reallocate reach toward light and non-buyers to grow penetration',
  94,'Ehrenberg-Bass',94,'approved'),

 ('RULE-PEN-003','roi','strategic','high','budget planning',
  'Excess Share of Voice (SOV minus SOM) is negative or near zero for a brand targeting share or penetration growth',
  'Budget or payback constraints make the increase infeasible',
  'Recommend increasing share of voice relative to share of market until ESOV is positive, subject to budget and payback constraints',
  85,'MSI (Peckham, IPA)',85,'approved'),

 ('RULE-PEN-005','brand_penetration','strategic','critical','loyalty investment proposal',
  'Investment is justified primarily by heavy-buyer purchase frequency',
  'None',
  'Flag the trade-off explicitly per the Double Jeopardy Law; recommend the investment be evaluated as a retention or defensive measure, not a primary growth lever, unless accompanied by penetration-focused activity',
  91,'Ehrenberg-Bass',91,'approved'),

 ('RULE-MA-001','mental_availability','strategic','critical','mental availability audit',
  'Mental Availability is below target AND CEP coverage is below the coverage threshold',
  'None',
  'Expand reach and refresh Distinctive Brand Assets to rebuild memory structures across the uncovered Category Entry Points',
  93,'Ehrenberg-Bass',93,'approved'),

 ('RULE-MA-002','mental_availability','tactical','high','brand tracking review',
  'DBA Fame Index has declined over two consecutive tracking waves',
  'A deliberate, approved rebrand is in flight',
  'Audit Distinctive Asset consistency across all active channels and correct drift before increasing spend',
  87,'Ehrenberg-Bass',87,'approved'),

 ('RULE-MA-003','mental_availability','strategic','high','media mix review',
  'Effective Reach is below 60% of category buyers AND frequency exceeds the category-typical saturation point',
  'None',
  'Reallocate budget from frequency to reach',
  88,'Ehrenberg-Bass',88,'approved'),

 ('RULE-MA-005','roi','strategic','high','budget split review',
  'Brand-building spend share falls outside the 40-60% recommended range (Binet & Field long/short balance)',
  'Category or margin evidence supports a documented deviation',
  'Flag the long- versus short-term investment imbalance and recommend rebalancing toward brand building unless evidence supports the deviation',
  84,'MSI (Binet & Field)',84,'approved'),

 ('RULE-PA-001','physical_availability','strategic','critical','availability audit',
  'Physical Availability score is below target AND distribution coverage is below its threshold',
  'None',
  'Expand distribution into uncovered channels and close coverage gaps before increasing demand-generation spend',
  93,'Ehrenberg-Bass',93,'approved'),

 ('RULE-DMK-001','digital_marketing','tactical','critical','creative asset review',
  'No identifiable Distinctive Brand Asset appears within the first 3 seconds (video) or the immediate frame (static)',
  'None',
  'Return the asset for revision; require insertion of an established Distinctive Brand Asset before approval',
  92,'Ehrenberg-Bass',92,'approved'),

 ('RULE-DMK-006','digital_marketing','strategic','critical','performance reporting',
  'Optimisation targets a vanity metric (likes, impressions) rather than an attributable business outcome',
  'None',
  'Reject the optimisation target and restate it against an attributable business outcome',
  95,'Ehrenberg-Bass',95,'approved')
ON CONFLICT (rule_id) DO NOTHING;
