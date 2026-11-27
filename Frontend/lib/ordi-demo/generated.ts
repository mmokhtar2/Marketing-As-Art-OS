// Written by sync-samples.mjs. Do not edit by hand.
import s0 from './samples/ecommerce_retail__customer_churn.json';
import s1 from './samples/ecommerce_retail__demand_forecast.json';
import s2 from './samples/ecommerce_retail__last_mile_routes.json';
import s3 from './samples/ecommerce_retail__promotion_lift.json';
import s4 from './samples/ecommerce_retail__stock_budget.json';
import s5 from './samples/energy_utilities__crew_schedule.json';
import s6 from './samples/energy_utilities__load_forecast.json';
import s7 from './samples/energy_utilities__outage_stress.json';
import s8 from './samples/financial_services__adviser_visit_routes.json';
import s9 from './samples/financial_services__capital_budget.json';
import s10 from './samples/financial_services__client_attrition.json';
import s11 from './samples/financial_services__fee_waiver.json';
import s12 from './samples/financial_services__liquidity_stress.json';
import s13 from './samples/financial_services__portfolio.json';
import s14 from './samples/financial_services__revenue_forecast.json';
import s15 from './samples/healthcare_operations__admissions_forecast.json';
import s16 from './samples/healthcare_operations__nurse_roster.json';
import s17 from './samples/healthcare_operations__surge_simulation.json';
import s18 from './samples/insurance__adjuster_roster.json';
import s19 from './samples/insurance__claim_triage.json';
import s20 from './samples/insurance__claims_forecast.json';
import s21 from './samples/logistics_supply_chain__delivery_delay.json';
import s22 from './samples/logistics_supply_chain__delivery_jobs.json';
import s23 from './samples/logistics_supply_chain__delivery_routes.json';
import s24 from './samples/logistics_supply_chain__disruption_stress.json';
import s25 from './samples/logistics_supply_chain__extra_staff.json';
import s26 from './samples/logistics_supply_chain__shipment_forecast.json';
import s27 from './samples/manufacturing__downtime_stress.json';
import s28 from './samples/manufacturing__product_mix.json';
import s29 from './samples/manufacturing__production_schedule.json';
import s30 from './samples/marketing_advertising__leads_forecast.json';
import s31 from './samples/marketing_advertising__media_mix.json';
import s32 from './samples/marketing_advertising__outreach_response.json';
import s33 from './samples/real_estate__maintenance_budget.json';
import s34 from './samples/real_estate__maintenance_teams.json';
import s35 from './samples/real_estate__occupancy_forecast.json';
import s36 from './samples/saas_technology__arr_forecast.json';
import s37 from './samples/saas_technology__success_capacity.json';
import s38 from './samples/saas_technology__success_review.json';

export const SAMPLE_FILES: ReadonlyArray<readonly [string, unknown]> = [
  ['ecommerce_retail__customer_churn', s0],
  ['ecommerce_retail__demand_forecast', s1],
  ['ecommerce_retail__last_mile_routes', s2],
  ['ecommerce_retail__promotion_lift', s3],
  ['ecommerce_retail__stock_budget', s4],
  ['energy_utilities__crew_schedule', s5],
  ['energy_utilities__load_forecast', s6],
  ['energy_utilities__outage_stress', s7],
  ['financial_services__adviser_visit_routes', s8],
  ['financial_services__capital_budget', s9],
  ['financial_services__client_attrition', s10],
  ['financial_services__fee_waiver', s11],
  ['financial_services__liquidity_stress', s12],
  ['financial_services__portfolio', s13],
  ['financial_services__revenue_forecast', s14],
  ['healthcare_operations__admissions_forecast', s15],
  ['healthcare_operations__nurse_roster', s16],
  ['healthcare_operations__surge_simulation', s17],
  ['insurance__adjuster_roster', s18],
  ['insurance__claim_triage', s19],
  ['insurance__claims_forecast', s20],
  ['logistics_supply_chain__delivery_delay', s21],
  ['logistics_supply_chain__delivery_jobs', s22],
  ['logistics_supply_chain__delivery_routes', s23],
  ['logistics_supply_chain__disruption_stress', s24],
  ['logistics_supply_chain__extra_staff', s25],
  ['logistics_supply_chain__shipment_forecast', s26],
  ['manufacturing__downtime_stress', s27],
  ['manufacturing__product_mix', s28],
  ['manufacturing__production_schedule', s29],
  ['marketing_advertising__leads_forecast', s30],
  ['marketing_advertising__media_mix', s31],
  ['marketing_advertising__outreach_response', s32],
  ['real_estate__maintenance_budget', s33],
  ['real_estate__maintenance_teams', s34],
  ['real_estate__occupancy_forecast', s35],
  ['saas_technology__arr_forecast', s36],
  ['saas_technology__success_capacity', s37],
  ['saas_technology__success_review', s38],
];

import r0 from './refusals/insurance__claim_triage.json';
import r1 from './refusals/marketing_advertising__outreach_response.json';
import r2 from './refusals/real_estate__occupancy_forecast.json';

export const REFUSAL_FILES: ReadonlyArray<readonly [string, unknown]> = [
  ['insurance__claim_triage', r0],
  ['marketing_advertising__outreach_response', r1],
  ['real_estate__occupancy_forecast', r2],
];
