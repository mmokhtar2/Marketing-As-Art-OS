/**
 * Google Tag Manager + Meta Pixel, one id each, in one place.
 *
 * The page gets exactly this GTM snippet (straight quotes only), once, inside <head>:
 *
 *   <script async src="https://www.googletagmanager.com/gtm.js?id=<GTM_CONTAINER_ID>"></script>
 *   <script>
 *     window.dataLayer = window.dataLayer || [];
 *     function gtag(){dataLayer.push(arguments);}
 *     gtag('js', new Date());
 *   </script>
 *
 * ...and this Meta Pixel base code, once, inside <head>:
 *
 *   <script src="https://connect.facebook.net/en_US/fbevents.js"></script>
 *   <script>fbq('init', '<META_PIXEL_ID>'); fbq('track', 'PageView');</script>
 *
 * CONSENT. The visitor's analytics choice is stored in localStorage under CONSENT_KEY by the cookie banner
 * (components/CookieConsent.tsx, and the banner at the end of public/landing.html). Neither snippet is
 * written into the HTML unconditionally: a small loader sits first in <head>, and it appends the script
 * elements above to <head> at once when the visitor has already allowed analytics, or when they press
 * "Allow analytics" in the banner (window.maaLoadAnalytics). Until then nothing from Google or Meta is
 * requested. "Essential only" loads nothing. (The Meta base code's usual <noscript> pixel <img> fallback is
 * deliberately left out here, since it would fire unconditionally and bypass this consent gate.)
 *
 * NOTE: the GTM snippet never pushes {'gtm.start': ..., event: 'gtm.js'} to the dataLayer (the standard Tag
 * Manager snippet does), so a container whose tags are triggered by "Container Loaded" / "Page View" may not fire.
 *
 * public/landing.html cannot import this file; it carries ANALYTICS_LOADER verbatim, and
 * __tests__/analytics-gtm.test.ts fails if the two ever differ.
 */
export const GTM_CONTAINER_ID = 'GTM-NGL2Q87S';
export const META_PIXEL_ID = '2532191020599966';
export const CONSENT_KEY = 'maa_cookie_consent';
export const GTM_SRC = `https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`;
export const META_PIXEL_SRC = 'https://connect.facebook.net/en_US/fbevents.js';

/** The body of the second script of the GTM snippet. */
export const GTM_INLINE_SCRIPT = `
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
`;

/** fbq() stub + init + first PageView — the Meta base code minus the <script src> load, which is appended separately. */
export const META_PIXEL_INLINE_SCRIPT = `
  !function(f,b,e,v,n,t,s)
  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
  n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];
  s.parentNode.insertBefore(t,s)}(window, document,'script',
  '${META_PIXEL_SRC}');
  fbq('init', '${META_PIXEL_ID}');
  fbq('track', 'PageView');
`;

/** The inline script that goes first in <head>: loads the snippets above once analytics has been allowed. */
export const ANALYTICS_LOADER = [
  '(function(){',
  'function load(){',
  'if(window.__maaGtm)return;window.__maaGtm=true;',
  `var s=document.createElement('script');s.async=true;s.src='${GTM_SRC}';document.head.appendChild(s);`,
  `var i=document.createElement('script');i.text=${JSON.stringify(GTM_INLINE_SCRIPT)};document.head.appendChild(i);`,
  `var p=document.createElement('script');p.text=${JSON.stringify(META_PIXEL_INLINE_SCRIPT)};document.head.appendChild(p);`,
  '}',
  'window.maaLoadAnalytics=load;',
  `try{if(localStorage.getItem('${CONSENT_KEY}')==='granted')load();}catch(e){}`,
  '})();',
].join('\n');
