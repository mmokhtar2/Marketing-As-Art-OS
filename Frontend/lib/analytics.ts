/**
 * Google Tag Manager, one container id in one place.
 *
 * The page gets exactly this snippet (straight quotes only), once, inside <head>:
 *
 *   <script async src="https://www.googletagmanager.com/gtm.js?id=<GTM_CONTAINER_ID>"></script>
 *   <script>
 *     window.dataLayer = window.dataLayer || [];
 *     function gtag(){dataLayer.push(arguments);}
 *     gtag('js', new Date());
 *   </script>
 *
 * CONSENT. The visitor's analytics choice is stored in localStorage under CONSENT_KEY by the cookie banner
 * (components/CookieConsent.tsx, and the banner at the end of public/landing.html). The snippet therefore is NOT
 * written into the HTML unconditionally: a small loader sits first in <head>, and it appends the two script elements
 * above to <head> at once when the visitor has already allowed analytics, or when they press "Allow analytics" in the
 * banner (window.maaLoadAnalytics). Until then nothing from Google is requested. "Essential only" loads nothing.
 *
 * NOTE: this snippet never pushes {'gtm.start': ..., event: 'gtm.js'} to the dataLayer (the standard Tag Manager
 * snippet does), so a container whose tags are triggered by "Container Loaded" / "Page View" may not fire.
 *
 * public/landing.html cannot import this file; it carries ANALYTICS_LOADER verbatim, and
 * __tests__/analytics-gtm.test.ts fails if the two ever differ.
 */
export const GTM_CONTAINER_ID = 'GTM-NGL2Q87S';
export const CONSENT_KEY = 'maa_cookie_consent';
export const GTM_SRC = `https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`;

/** The body of the second script of the snippet. */
export const GTM_INLINE_SCRIPT = `
  window.dataLayer = window.dataLayer || [];
  function gtag(){dataLayer.push(arguments);}
  gtag('js', new Date());
`;

/** The inline script that goes first in <head>: loads the snippet above once analytics has been allowed. */
export const ANALYTICS_LOADER = [
  '(function(){',
  'function load(){',
  'if(window.__maaGtm)return;window.__maaGtm=true;',
  `var s=document.createElement('script');s.async=true;s.src='${GTM_SRC}';document.head.appendChild(s);`,
  `var i=document.createElement('script');i.text=${JSON.stringify(GTM_INLINE_SCRIPT)};document.head.appendChild(i);`,
  '}',
  'window.maaLoadAnalytics=load;',
  `try{if(localStorage.getItem('${CONSENT_KEY}')==='granted')load();}catch(e){}`,
  '})();',
].join('\n');
