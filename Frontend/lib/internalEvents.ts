/** Operational events (security guards, schedulers, telemetry) are for operators, never customers. */
export function isCustomerEvent(row: { event_type?: unknown; status?: unknown }): boolean {
  if (/^(security_|cron_|telemetry)/i.test(String(row.event_type ?? ''))) return false;
  return String(row.status ?? '').toUpperCase() !== 'BLOCKED';
}
