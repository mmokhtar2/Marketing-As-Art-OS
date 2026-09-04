// DEPRECATED — superseded by the token-based inspection route at
// app/(dashboard)/[inspectionToken]/page.tsx (see lib/inspectionRoutes.ts).
// This /Nvidia/* path must not resolve to anything: the task specification
// requires zero "Nvidia" wording in any live inspection URL. Physically
// deleting this file was blocked by a tool-level restriction (device_bash
// cannot delete files on the user's machine) — see the delivery report for
// the one-line manual cleanup this still needs.
import { notFound } from 'next/navigation';
export default function DeprecatedNvidiaRoute(): never {
  notFound();
}
