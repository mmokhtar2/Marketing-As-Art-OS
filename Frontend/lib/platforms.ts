/**
 * The connector catalogue, shared by Ecosystem Connect and Settings > Integrations
 * so both list the same platforms and count the same connections.
 */
export type Platform = {
  id: string; name: string; sub: string; icon: string; color: string;
  authType: string; authUrl?: string; note?: string; backendProvider?: string; oauthSurface?: string;
  // Store-scoped providers (SHOPLINE) need the merchant's store handle before an
  // authorization URL can be built.
  needsHandle?: boolean;
};

export const PLATFORMS: { category: string; items: Platform[] }[] = [
  {
    category: 'Advertising',
    items: [
      {
        // Routed through the backend OAuth flow (/api/auth/meta/*), same as
        // every other provider. The previous client-side dialog URL pointed at
        // /auth/callback/meta, a route that does not exist in this app, so the
        // authorization code was always discarded.
        id: 'meta_ads', name: 'Meta Ads', sub: 'Facebook & Instagram Ads', icon: '📘',
        color: '#1877F2', authType: 'oauth', backendProvider: 'meta', oauthSurface: 'ads',
      },
      {
        // Snapchat Marketing API via /api/auth/snapchat/* (SNAP_CLIENT_ID, SNAP_CLIENT_SECRET_KEY).
        id: 'snapchat_ads', name: 'Snapchat Ads', sub: 'Story & Discover Ads', icon: '👻',
        color: '#FFFC00', authType: 'oauth', backendProvider: 'snapchat',
      },
    ]
  },
  {
    category: 'Social Channels',
    items: [
      {
        // Instagram API use case added to the Meta app on 2026-08-29 with the
        // Facebook-login permission set, so this connect is live.
        id: 'instagram', name: 'Instagram', sub: 'Posts, Stories & Reels', icon: '📸',
        color: '#E4405F', authType: 'oauth', backendProvider: 'meta', oauthSurface: 'instagram',
      },
      {
        // Facebook Pages: posting and engagement on the Page itself, separate
        // from the Meta Ads tile which covers ad accounts.
        id: 'facebook', name: 'Facebook', sub: 'Pages, Posts & Engagement', icon: '📘',
        color: '#1877F2', authType: 'oauth', backendProvider: 'meta', oauthSurface: 'facebook',
      },
      {
        id: 'tiktok', name: 'TikTok', sub: 'Short-form Video', icon: '🎵',
        color: '#69C9D0', authType: 'oauth', backendProvider: 'tiktok',
      },
      // REMOVED 2026-08-29: a second tile with id 'facebook' sat here, hardcoded
      // authType 'connected' / "Connected via access token". It was (a) a
      // duplicate React key against the real Facebook tile above, and (b) a
      // fabricated connected state -- there is no per-user Facebook token behind
      // it. The real Facebook Pages connect is the tile above, which goes through
      // /api/auth/meta/auth-url?surface=facebook.
      {
        id: 'youtube', name: 'YouTube', sub: 'Video & Shorts', icon: '▶️',
        color: '#FF0000', authType: 'oauth', backendProvider: 'google',
      },
      {
        // Fixed 2026-08-29: was hardcoded authType 'connected' / "Connected via
        // access token" with no per-user token behind it. Now a real OAuth tile
        // backed by /api/auth/linkedin/*.
        id: 'linkedin', name: 'LinkedIn', sub: 'Professional Network', icon: '💼',
        color: '#0A66C2', authType: 'oauth', backendProvider: 'linkedin',
      },
      {
        id: 'twitter', name: 'X / Twitter', sub: 'Tweets & Spaces', icon: '🐦',
        color: '#1D9BF0', authType: 'oauth', backendProvider: 'twitter',
      },
      {
        id: 'pinterest', name: 'Pinterest', sub: 'Visual Discovery', icon: '📌',
        color: '#E60023', authType: 'oauth', backendProvider: 'pinterest',
      },
    ]
  },
  {
    category: 'E-Commerce',
    items: [
      { id: 'shopify',     name: 'Shopify',         sub: 'Online Store',     icon: '🛍️', color: '#96BF48', authType: 'api_key' },
      {
        // Built 2026-09-03 under the signed MAA x SHOPLINE Development and
        // Referral Agreement. Registered in the SHOPLINE Partner Portal as a
        // CUSTOMIZED app (app key fbb41e90...), which needs no App Store review
        // -- that is what lets the Live Customer pilot merchant of Schedule I
        // §4 be onboarded now. Conversion to a Public app happens only after
        // SHOPLINE approves Launch (§3.1h).
        //
        // SHOPLINE is store-scoped, so unlike every other tile this one needs
        // the merchant's store handle before it can build an authorization URL.
        // Until SHOPLINE's written trademark consent is on file (DRA §6.3) the
        // tile carries no SHOPLINE logo or mark.
        id: 'shopline', name: 'SHOPLINE', sub: 'Online Store', icon: '🏪',
        color: '#000000', authType: 'oauth', backendProvider: 'shopline', needsHandle: true,
      },
      { id: 'woocommerce', name: 'WooCommerce',      sub: 'WordPress Store',  icon: '🛒', color: '#7F54B3', authType: 'api_key' },
    ]
  },
  {
    category: 'Analytics & SEO',
    items: [
      {
        id: 'ga4', name: 'Google Analytics 4', sub: 'Website Traffic', icon: '📊',
        color: '#E37400', authType: 'oauth', backendProvider: 'google',
      },
      { id: 'semrush',       name: 'SEMrush',              sub: 'SEO & Keywords',      icon: '🔎', color: '#FF642D', authType: 'api_key' },
      { id: 'meta_pixel',    name: 'Meta Pixel',           sub: 'Conversion Tracking', icon: '🎯', color: '#1877F2', authType: 'api_key', note: 'Enter your own Meta Pixel ID. It is stored for your account only.' },
      { id: 'hotjar',        name: 'Hotjar',               sub: 'Heatmaps',            icon: '🔥', color: '#FF3C00', authType: 'api_key' },
    ]
  },
  {
    category: 'CRM & Email',
    items: [
      {
        // Fixed 2026-08-29: this tile was authType 'api_key', so clicking it
        // opened a paste-your-key box -- while a full HubSpot OAuth flow
        // (/api/auth/hubspot/*) existed in the backend and was unreachable
        // from the UI. OAuth is the better path: no key handling, and the
        // token can be revoked from HubSpot's side.
        id: 'hubspot', name: 'HubSpot', sub: 'CRM & Marketing Hub', icon: '🧲',
        color: '#FF7A59', authType: 'oauth', backendProvider: 'hubspot',
      },
      { id: 'mailchimp',  name: 'Mailchimp',  sub: 'Email Campaigns',     icon: '✉️', color: '#FFE01B', authType: 'api_key' },
      { id: 'klaviyo',    name: 'Klaviyo',    sub: 'Email & SMS',         icon: '📧', color: '#1F1F1F', authType: 'api_key' },
      {
        id: 'salesforce', name: 'Salesforce', sub: 'Enterprise CRM',      icon: '☁️',
        color: '#00A1E0', authType: 'oauth', backendProvider: 'salesforce',
      },
      {
        id: 'zoho', name: 'Zoho CRM', sub: 'CRM Platform', icon: '🔷',
        color: '#E42527', authType: 'oauth', backendProvider: 'zoho',
      },
    ]
  },
  {
    category: 'Messaging',
    items: [
      {
        id: 'whatsapp', name: 'WhatsApp Business', sub: 'Customer Conversations & Nurture', icon: '💬',
        color: '#25D366', authType: 'managed',
        note: 'Set up with our team; no self-serve connection yet.',
      },
    ]
  },
  {
    category: 'Google Workspace',
    items: [
      { id: 'gcal', name: 'Google Calendar', sub: 'Content & Holiday Calendar', icon: '📅', color: '#4285F4', authType: 'oauth', backendProvider: 'google' },
    ]
  },
];
