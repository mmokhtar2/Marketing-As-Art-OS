import { createClient } from '@supabase/supabase-js'

// PROJECT_IDENTITY: ftqbsvzwcwnvonyobgmn
const supabaseUrl = 'https://ftqbsvzwcwnvonyobgmn.supabase.co'
const supabaseAnonKey = 'sb_publishable_eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE'

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    flowType: 'pkce',
  },
})

export const MAA_CONSTANTS = {
  BRAND_ID: '6872580a-993d-4c3d-986c-2f95c10214a1',
  BACKEND_URL: 'http://127.0.0.1:8000',
  STORAGE_BUCKET: 'maa-images'
}