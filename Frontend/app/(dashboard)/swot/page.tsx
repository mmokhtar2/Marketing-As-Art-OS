import { redirect } from 'next/navigation';

// The old /swot screen showed hardcoded demo competitors and figures. SWOT lives at /swot-workspace.
export default function SwotRedirect() {
  redirect('/swot-workspace');
}
