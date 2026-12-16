'use client';

import React, { useState, useEffect } from 'react';
import { Database, Search, Filter, FolderArchive, Calendar } from 'lucide-react';
import { MAA_CONSTANTS } from '@/lib/supabase';
import { authedFetch } from '@/lib/api/authedFetch';

const BACKEND = MAA_CONSTANTS.BACKEND_URL;

interface MemoryRecord {
  id?: string;
  title: string;
  date?: string;
  type?: string;
  roas?: string | number;
  [key: string]: unknown;
}

export default function NeuralArchive() {
  const [records, setRecords] = useState<MemoryRecord[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    // GET /api/brand/memory (Backend/main.py get_brand_memory) does not return a
    // list — it returns a single flat object for the most recently updated
    // business row: {brand_name, brand_voice, positioning, campaign_history}
    // (or {} if none). The old parsing looked for data.records/data.memory,
    // which never exist, so this page always rendered "No memory records
    // saved yet." even with real data in Supabase. Adapt to the real shape:
    // treat the one brand summary as a single record.
    authedFetch(`${BACKEND}/api/brand/memory`)
      .then(r => (r.ok ? r.json() : Promise.reject()))
      .then(data => {
        if (Array.isArray(data)) { setRecords(data); return; }
        if (data && (data.records || data.memory)) { setRecords(data.records ?? data.memory ?? []); return; }
        if (data && data.brand_name) {
          setRecords([{
            id: data.brand_name,
            title: data.brand_name,
            type: 'Brand DNA',
            date: undefined,
            positioning: data.positioning,
            brand_voice: data.brand_voice,
          }]);
          return;
        }
        setRecords([]);
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, []);

  const filtered = (records ?? []).filter(r =>
    !query.trim() || r.title?.toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="relative w-full h-screen flex flex-col p-8 overflow-hidden text-white">
      <div
        className="absolute inset-0 z-0 bg-cover bg-center bg-no-repeat opacity-40"
        style={{ backgroundImage: "url('/assets/archive.jpg')" }}
      />

      <div className="relative z-10 w-full max-w-[1600px] mx-auto flex flex-col h-full gap-6 transform scale-[0.85] origin-top overflow-hidden">
        <div className="flex-shrink-0 flex flex-col md:flex-row justify-between items-center border-b border-white/10 pb-6 gap-4">
          <h1 className="text-3xl font-black uppercase tracking-widest flex items-center gap-3">
            <Database className="text-[#7ce0a0]" /> Brand Memory Archive
          </h1>

          <div className="flex gap-4 w-full md:w-auto">
            <div className="flex items-center gap-2 bg-transparent border border-white/20 rounded-full px-4 py-2 flex-1 md:w-64">
              <Search size={16} className="text-white/40" />
              <input
                type="text"
                id="archive-search"
                aria-label="Search saved records"
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search saved records..."
                className="bg-transparent border-none outline-none text-xs text-white placeholder:text-white/30 w-full font-mono"
              />
            </div>
            <button className="p-2 border border-white/20 rounded-full bg-transparent hover:bg-white/10 transition-colors">
              <Filter size={16} className="text-white/70" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2">
          {loading && (
            <p className="text-white/30 text-sm font-mono text-center py-16">Loading memory records…</p>
          )}
          {!loading && error && (
            <p className="text-white/30 text-sm font-mono text-center py-16">
              Brand memory is unavailable right now. Refresh to retry.
            </p>
          )}
          {!loading && !error && filtered.length === 0 && (
            <p className="text-white/30 text-sm font-mono text-center py-16">
              No memory records saved yet.
            </p>
          )}
          {!loading && !error && filtered.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 pb-8">
              {filtered.map((item, i) => (
                <div
                  key={item.id ?? i}
                  className="bg-transparent border border-white/10 hover:border-[#7ce0a0]/50 rounded-2xl p-5 cursor-pointer transition-all group hover:bg-white/[0.03] flex flex-col justify-between h-40 shadow-[0_0_30px_rgba(0,0,0,0.2)]"
                >
                  <div>
                    <div className="flex justify-between items-start mb-2">
                      <FolderArchive size={20} className="text-[#7ce0a0] opacity-60 group-hover:opacity-100 transition-opacity" />
                      {item.type && (
                        <span className="text-[9px] font-mono border border-white/10 px-2 py-0.5 rounded uppercase text-white/50">
                          {item.type}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-white truncate">{item.title}</h3>
                    {item.date && (
                      <div className="flex items-center gap-1 text-[10px] text-white/40 mt-1 font-mono">
                        <Calendar size={10} /> {item.date}
                      </div>
                    )}
                  </div>
                  {item.roas && (
                    <div className="text-xs font-mono font-bold text-[#7ce0a0] text-right group-hover:scale-105 transition-transform">
                      Recorded ROAS: {item.roas}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex-shrink-0 text-center opacity-20 pb-2">
          <p className="text-[8px] font-mono tracking-[1.5em] uppercase italic">
            Brand Memory · /api/brand/memory
          </p>
        </div>
      </div>
    </div>
  );
}
