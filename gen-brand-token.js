import { createClient } from '@supabase/supabase-js'

const supabase = createClient(
  'https://ftqbsvzwcwnvonyobgmn.supabase.co',
  'sb_publishable_3sUJDrBKBptdrrswOQ4pQQ_2SYad5FZ'
)

async function run() {
  // 1. Sign in to get a valid session token
  const { data, error } = await supabase.auth.signInWithPassword({
    email: 'maaasaai@outlook.com',
    password: 'Qwert@123'
  })
  
  if (error) {
    console.log('Login Error:', error.message)
    return
  }
  
  console.log('Login Success! Valid Access Token:\n', data.session.access_token)

  // 2. Ensure the specific Brand ID is linked to this user
  const { error: brandError } = await supabase
    .from('brands')
    .upsert({
      id: 'aface88c-4c54-4908-981a-85e62118763c',
      user_id: '5f51eff9-f805-4e55-8c59-44f646c9eef6',
      name: 'Brand C - MAA'
    })

  if (brandError) {
    console.log('Brand Upsert Error:', brandError.message)
  } else {
    console.log('Brand C linked successfully with ID: aface88c-4c54-4908-981a-85e62118763c')
  }
}

run()
