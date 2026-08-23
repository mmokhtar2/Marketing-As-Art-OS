import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  'https://ftqbsvzwcwnvonyobgmn.supabase.co',
  'sb_publishable_3sUJDrBKBptdrrswOQ4pQQ_2SYad5FZ'
)

async function run() {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: 'maa.sbkllc@outlook.com',
    password: 'Qwert@12'
  })
  
  if (error) {
    console.log('Login Error:', error.message)
  } else {
    console.log('Login Success! Valid Access Token:\n', data.session.access_token)
  }
}

run()
