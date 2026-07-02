'use client'
import React, { useEffect, useState } from 'react'
import { createClient } from '@supabase/supabase-js'

// HARDCODED ACCESS - VERIFIED FROM INFRASTRUCTURE #2
const supabase = createClient(
    'https://ftqbsvzwcwnvonyobgmn.supabase.co', 
    'sb_publishable_eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE'
)

export default function CampaignList() {
  const [missions, setMissions] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    // 1. Initial Load of Archive
    const loadArchive = async () => {
      try {
        const { data } = await supabase
          .from('campaigns')
          .select('*')
          .order('created_at', { ascending: false })
          .limit(10)
        
        if (data) setMissions(data)
      } catch (err) {
        console.error("Vault Access Error:", err)
      } finally {
        setLoading(false)
      }
    }
    loadArchive()

    // 2. Realtime Subscription (MAA-STREAM-v1)
    const channel = supabase.channel('maa_realtime')
      .on('postgres_changes', 
        { event: 'INSERT', schema: 'public', table: 'campaigns' }, 
        (payload) => {
          console.log("New Mission Intercepted:", payload.new)
          setMissions((prev) => [payload.new, ...prev])
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [])

  if (loading) return <div className="text-[10px] text-zinc-600 animate-pulse uppercase tracking-widest">Accessing Neural Archive...</div>

  return (
    <div className="flex flex-col gap-4 mt-2 overflow-y-auto max-h-[380px] pr-2 custom-scrollbar">
      {missions.length === 0 && (
        <p className="text-[9px] text-zinc-700 uppercase italic tracking-tighter">No operational history found in vault.</p>
      )}
      
      {missions.map((m) => (
        <div key={m.id} className="p-4 border border-white/5 bg-zinc-950/60 rounded-sm hover:border-emerald-500/30 transition-all group">
          
          {/* IMAGE SECTION: DISPLAYS AI GENERATED ART */}
          {m.image_url && (
            <div className="w-full h-32 mb-4 overflow-hidden rounded-sm border border-white/10 bg-zinc-900">
              <img 
                src={m.image_url} 
                alt="Neural Art Asset" 
                className="w-full h-full object-cover grayscale opacity-60 group-hover:grayscale-0 group-hover:opacity-100 transition-all duration-700 ease-in-out" 
              />
            </div>
          )}

          <div className="flex justify-between items-center mb-2">
            <span className="text-[9px] font-black text-white/40 uppercase tracking-[0.2em]">{m.platform}</span>
            <span className={`text-[7px] font-black px-2 py-0.5 rounded-full border ${
              m.status === 'SUCCESS' ? 'text-emerald-400 border-emerald-500/20 bg-emerald-500/5' : 'text-red-400 border-red-500/20 bg-red-500/5'
            }`}>
                {m.status}
            </span>
          </div>

          <p className="text-[11px] text-zinc-400 leading-relaxed font-mono italic line-clamp-2 group-hover:text-zinc-200">
            "{m.content}"
          </p>

          <div className="mt-3 flex justify-between items-center opacity-30 text-[7px] uppercase tracking-widest font-bold">
             <span>{m.name || "UNNAMED MISSION"}</span>
             <span>{new Date(m.created_at).toLocaleTimeString()}</span>
          </div>
        </div>
      ))}
    </div>
  )
}