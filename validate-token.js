import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  'https://ftqbsvzwcwnvonyobgmn.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZ0cWJzdnp3Y3dudm9ueW9iZ21uIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzMyNTY1MjUsImV4cCI6MjA4ODgzMjUyNX0.GAP2SOnyOA1zSjhWKEi-N7OqVRkJDobj7HSO3fKvzuE',
  {
    auth: { persistSession: false }
  }
)

async function validate() {
  const token = 'eyJhbGciOiJFUzI1NiIsImtpZCI6ImEyZDYwZWI0LTNhMzEtNDZlOS1hMTliLWQwZjNjMzY5ZmYxZiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJodHRwczovL2Z0cWJzdnp3Y3dudm9ueW9iZ21uLnN1cGFiYXNlLmNvL2F1dGgvdjEiLCJzdWIiOiI1ZjUxZWZmOS1mODA1LTRlNTUtOGM1OS00NGY2NDZjOWVlZjYiLCJhdWQiOiJhdXRoZW50aWNhdGVkIiwiZXhwIjoxNzg3NDkxNjUyLCJpYXQiOjE3ODc0ODgwNTIsImVtYWlsIjoibWFhYXNhYWlAb3V0bG9vay5jb20iLCJwaG9uZSI6IiIsImFwcF9tZXRhZGF0YSI6eyJwcm92aWRlciI6ImVtYWlsIiwicHJvdmlkZXJzIjpbImVtYWlsIl19LCJ1c2VyX21ldGFkYXRhIjp7ImVtYWlsX3ZlcmlmaWVkIjp0cnVlfSwicm9sZSI6ImF1dGhlbnRpY3F0ZWQiLCJhYWwiOiJhYWwxIiwiYW1yIjpbeyJtZXRob2QiOiJwYXNzd29yZCIsInRpbWVzdGFtcCI6MTc4NzQ4ODA1Mn1dLCJzZXNzaW9uX2lkIjoiMjM0ZDBkYTAtNjk2Mi00YTNiLThjZDAtYWMxYWJkZTE0OGEwIiwiaXNfYW5vbnltb3VzIjpmYWxzZX0.S2-Hrxi7MlnboYk4JjoB8b5JXtP4Exb3as8PDfbNZz79J6P1x0Y1V5t-tiW64BSNNbr_NG765bXxA73aHWy0UA'
  
  const { data: { user }, error } = await supabase.auth.getUser(token)

  if (error) {
    console.log('Validation Failed:', error.message)
  } else {
    console.log('Token is valid! Authenticated User ID:', user.id)
    console.log('Email:', user.email)
  }
}

validate()
