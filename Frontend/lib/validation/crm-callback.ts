/**
 * Input schema for the CRM OAuth callback.
 *
 * `state` is round-tripped through the CRM provider and is therefore fully
 * attacker-controllable: anyone can call the callback URL with any state they
 * like. Its three fields were being split off the string and forwarded to the
 * backend unvalidated, so an arbitrary `platform` string and an arbitrary
 * `brand_id` reached the token-exchange endpoint. Validate at the boundary.
 */
import { z } from 'zod';

/** The only CRMs with a registered redirect URI. Anything else is not ours. */
export const CRM_PLATFORMS = ['hubspot', 'zoho', 'salesforce'] as const;

/** Zoho routes by data centre; the suffix is part of the API host. */
export const ZOHO_DATA_CENTERS = ['com', 'eu', 'in', 'com.au', 'jp', 'ca'] as const;

export const crmCallbackStateSchema = z.object({
  platform: z.enum(CRM_PLATFORMS),
  brand_id: z.string().uuid(),
  data_center: z.enum(ZOHO_DATA_CENTERS).default('com'),
});

export type CrmCallbackState = z.infer<typeof crmCallbackStateSchema>;

/** OAuth authorization codes are opaque; bound the length and character set. */
export const crmAuthCodeSchema = z
  .string()
  .min(1)
  .max(2048)
  .regex(/^[A-Za-z0-9._~+/=-]+$/, 'authorization code contains unexpected characters');

/**
 * Parse the `state` query parameter, which the provider returns verbatim in the
 * form "platform:brand_id" or "platform:brand_id:data_center".
 */
export function parseCrmCallbackState(state: string) {
  const [platform = '', brand_id = '', data_center] = state.split(':');
  return crmCallbackStateSchema.safeParse({
    platform: platform.toLowerCase(),
    brand_id,
    ...(data_center ? { data_center: data_center.toLowerCase() } : {}),
  });
}
