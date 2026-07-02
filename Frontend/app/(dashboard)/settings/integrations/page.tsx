'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { CheckCircle, XCircle, AlertCircle, RefreshCw, ExternalLink, Lock, Unlock, Settings2 } from 'lucide-react';

const BACKEND_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'https://marketing-as-art-backend.onrender.com';

// ── Integration catalogue ─────────────────────────────────────────────────────
const INTEGRATIONS = [
  {
    category: 'Advertising',
    items: [
      { id: 'meta_ads',     name: 'Meta Ads',          icon: '📘', authType: 'oauth',     description: 'Facebook & Instagram Ads' },
      { id: 'google_ads',   name: 'Google Ads',         icon: '🔍', authType: 'oauth',     description: 'Search & Display Network' },
      { id: 'tiktok_ads',   name: 'TikTok Ads',         icon: '🎵', authType: 'coming_soon', description: 'Short-form Video Ads' },
      { id: 'linkedin_ads', name: 'LinkedIn Ads',        icon: '💼', authType: 'oauth',     description: 'B2B Sponsored Content' },
      { id: 'twitter_ads',  name: 'X / Twitter Ads',    icon: '🐦', authType: 'coming_soon', description: 'Promoted Tweets' },
    ],
  },
  {
    category: 'Social Channels',
    items: [
      { id: 'instagram', name: 'Instagram',     icon: '📸', authType: 'oauth',     description: 'Posts, Stories & Reels' },
      { id: 'facebook',  name: 'Facebook',      icon: '👍', authType: 'connected', description: 'Pages & Groups — connected via access token' },
      { id: 'tiktok',   name: 'TikTok',         icon: '🎵', authType: 'oauth',     description: 'Short-form Video' },
      { id: 'youtube',  name: 'YouTube',         icon: '▶️', authType: 'oauth',     description: 'Video & Shorts' },
      { id: 'linkedin', name: 'LinkedIn',        icon: '💼', authType: 'connected', description: 'Professional Network — connected via access token' },
      { id: 'twitter',  name: 'X / Twitter',    icon: '🐦', authType: 'oauth',     description: 'Tweets & Spaces' },
      { id: 'pinterest', name: 'Pinterest',     icon: '📌', authType: 'oauth',     description: 'Visual Discovery' },
    ],
  },
  {
    category: 'Messaging',
    items: [
      { id: 'whatsapp', name: 'WhatsApp Business', icon: '💬', authType: 'connected', description: 'Customer Conversations — WABA 1883731068950523' },
      { id: 'sms',      name: 'SMS',               icon: '📱', authType: 'coming_soon', description: 'Text Marketing' },
      { id: 'telegram', name: 'Telegram',          icon: '✈️', authType: 'coming_soon', description: 'Bot & Broadcasts' },
    ],
  },
  {
    category: 'Analytics & SEO',
    items: [
      { id: 'ga4',           name: 'Google Analytics 4',    icon: '📊', authType: 'oauth',    description: 'Website Traffic' },
      { id: 'google_search', name: 'Google Search Console', icon: '🌐', authType: 'oauth',    description: 'SEO Performance' },
      { id: 'semrush',       name: 'SEMrush',               icon: '🔎', authType: 'api_key',  description: 'SEO & Keywords' },
      { id: 'meta_pixel',    name: 'Meta Pixel',            icon: '🎯', authType: 'api_key',  description: 'Conversion Tracking' },
      { id: 'hotjar',        name: 'Hotjar',                icon: '🔥', authType: 'api_key',  description: 'Heatmaps & Recordings' },
    ],
  },
  {
    category: 'E-Commerce',
    items: [
      { id: 'shopify',     name: 'Shopify',     icon: '🛍️', authType: 'api_key',     description: 'Online Store' },
      { id: 'woocommerce', name: 'WooCommerce', icon: '🛒', authType: 'api_key',     description: 'WordPress Store' },
      { id: 'amazon',      name: 'Amazon',      icon: '📦', authType: 'coming_soon', description: 'Marketplace' },
      { id: 'noon',        name: 'Noon',        icon: '🟡', authType: 'coming_soon', description: 'MENA Marketplace' },
    ],
  },
  {
    category: 'CRM & Email',
    items: [
      { id: 'hubspot',    name: 'HubSpot',    icon: '🧲', authType: 'api_key',  description: 'CRM & Marketing Hub' },
      { id: 'mailchimp',  name: 'Mailchimp',  icon: '✉️', authType: 'api_key',  description: 'Email Campaigns' },
      { id: 'klaviyo',    name: 'Klaviyo',    icon: '📧', authType: 'api_key',  description: 'Email & SMS' },
      { id: 'salesforce', name: 'Salesforce', icon: '☁️', authType: 'oauth',    description: 'Enterprise CRM' },
      { id: 'zoho',       name: 'Zoho CRM',   icon: '🔷', authType: 'oauth',    description: 'CRM Platform' },
    ],
  },
];

// IDs that are always considered connected (server-side tokens in .env)
const SERVER_CONNECTED = new Set(['facebook', 'linkedin', 'whatsapp']);

type StatusMap = Record<string, 'connected' | 'disconnected' | 'loading'>;

export default function IntegrationsPage() {
  const [statusMap, setStatusMap] = useState<StatusMap>({});
  const [activeFilter, setActiveFilter] = useState<'ALL' | 'CONNECTED' | 'NOT CONNECTED' | 'ERRORS'>('ALL');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const allItems = INTEGRATIONS.flatMap(c => c.items);

  const checkStatuses = useCallback(async () => {
    setRefreshing(true);
    const userId = typeof window !== 'undefined'
      ? (localStorage.getItem('maa_user_id') || 'anonymous')
      : 'anonymous';

    const results: StatusMap = {};

    // Server-pre-connected items
    SERVER_CONNECTED.forEach(id => { results[id] = 'connected'; });

    // Check Google OAuth
    try {
      const r = await fetch(`${BACKEND_URL}/api/oa