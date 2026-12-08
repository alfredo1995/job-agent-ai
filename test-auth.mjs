import { createClient } from '@supabase/supabase-js';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(url, key);

// Create user with admin API
const email = 'test.user@example.com';
const password = 'TestPass123!';
const { data: userData, error: userError } = await supabase.auth.admin.createUser({
  email,
  password,
  email_confirm: true
});
if (userError) console.log('Create user error:', userError.message);
else {
  console.log('Created user:', userData.user?.id);
  // Check profile
  const { data: profileData, error: profileError } = await supabase.from('profiles').select('*').eq('id', userData.user.id);
  if (profileError) console.log('Profile error:', profileError.message);
  else console.log('Profile:', profileData);
  
  // Test login with anon key
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const anonClient = createClient(url, anonKey);
  const { data: loginData, error: loginError } = await anonClient.auth.signInWithPassword({ email, password });
  if (loginError) console.log('Login error:', loginError.message);
  else console.log('Login:', loginData.user?.id);
}