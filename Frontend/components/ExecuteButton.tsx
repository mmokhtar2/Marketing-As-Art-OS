'use client'
import React, { useState } from 'react'

export default function ExecuteButton() {
  const [status, setStatus] = useState<'IDLE' | 'LOADING' | 'SUCCESS' | 'ERROR'>('IDLE')

  const handleExecute = async () => {
    setStatus('LOADING')
    console.log("[*] Attempting to wake Neural Engine at http://127.0.0.1:8000")

    try {
      const res = await fetch('http://127.0.0.1:8000/api/v1/automate/generate', {
        method: 'POST',
        headers: { 
            'Content-Type': 'application/json',
            'x-maa-access-key': 'sb_publishable_eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE' 
        },
        body: JSON.stringify({
          campaign_name: "Neural Aura Genesis",
          platform: "linkedin",
          brand_id: "6872580a-993d-4c3d-986c-2f95c10214a1"
        })
      })

      if (!res.ok) {
        const errorText = await res.text()
        console.error("[!] Server Responded with Error:", errorText)
        throw new Error('Server Rejected Request')
      }
      
      const data = await res.json()
      console.log("[+] Mission Success:", data)
      setStatus('SUCCESS')
      setTimeout(() => setStatus('IDLE'), 3000)

    } catch (e) { 
        console.error("[!] CONNECTION FAILED. Is the Python Backend running on port 8000?")
        setStatus('ERROR')
        setTimeout(() => setStatus('IDLE'), 4000)
    }
  }

  return (
    <button 
      onClick={handleExecute}
      disabled={status === 'LOADING'}
      className={`w-full py-5 font-black uppercase text-[10px] tracking-[0.5em] transition-all duration-300 border
        ${status === 'LOADING' ? 'bg-zinc-900 text-zinc-500 border-zinc-800 animate-pulse cursor-wait' : 
          status === 'SUCCESS' ? 'bg-emerald-500 text-black border-emerald-400' :
          status === 'ERROR' ? 'bg-red-500 text-white border-red-400 shadow-[0_0_15px_rgba(239,68,68,0.4)]' :
          'bg-white text-black border-white hover:bg-emerald-400 hover:border-emerald-400 active:scale-[0.97]'}
      `}
    >
      {status === 'LOADING' ? 'Neural Engine Active...' : 
       status === 'SUCCESS' ? 'Mission Dispatched' :
       status === 'ERROR' ? 'Connection Failed' : 'Execute Mission'}
    </button>
  )
}