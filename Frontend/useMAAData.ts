import { useState, useEffect } from 'react'

export function useMAAStatus() {
  const [status, setStatus] = useState<any>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    async function checkBackend() {
      try {
        const response = await fetch('http://127.0.0.1:8000/')
        const data = await response.json()
        setStatus(data)
      } catch (error) {
        console.error("MAA Backend Offline", error)
      } finally {
        setLoading(false)
      }
    }
    checkBackend()
  }, [])

  return { status, loading }
}