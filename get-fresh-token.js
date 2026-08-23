import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  'https://ftqbsvzwcwnvonyobgmn.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE',
  { auth: { persistSession: false } }
)

async function getFreshToken() {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: 'maaasaai@outlook.com',
    password: 'Qwert@123'
  })

  if (error) {
    console.log('Sign-in Error:', error.message)
  } else {
    console.log('SUCCESS! Fresh Valid Access Token:\n', data.session.access_token)
  }
}

getFreshToken()
