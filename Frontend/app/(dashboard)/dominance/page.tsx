import { redirect } from 'next/navigation';

/**
 * /dominance had no data source: it once showed an invented "Neural Authority
 * Index", then a NOT CONNECTED notice. Competitor scoring is real on
 * /market-opportunity, and the strategy engine carries the dominance radar,
 * so this route now goes there instead of standing as an empty screen.
 */
export default function DominanceRedirect() {
  redirect('/market-opportunity');
}
