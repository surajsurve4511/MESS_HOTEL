/** Manual development helper. Credentials must be supplied through the environment.
 * Author: Codex. Updated: 2026-10-14. Never log credentials.
 */
import { createClient } from '@supabase/supabase-js';

const requiredEnvironment = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'TEST_USER_EMAIL', 'TEST_USER_PASSWORD'];
for (const name of requiredEnvironment) {
    if (!process.env[name]?.trim()) throw new Error(`Missing required environment variable: ${name}`);
}

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testAuthMe() {
  console.log('Logging in...');
  const startLogin = Date.now();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: process.env.TEST_USER_EMAIL,
    password: process.env.TEST_USER_PASSWORD
  });
  console.log(`Login took ${Date.now() - startLogin}ms`);

  if (error) {
    console.error('Login failed:', error.message);
    return;
  }

  const token = data.session.access_token;
  console.log('Fetching /api/auth/me...');
  
  const startMe = Date.now();
  try {
    const res = await fetch('http://localhost:3001/api/auth/me', {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    console.log(`Fetch took ${Date.now() - startMe}ms`);
    
    if (!res.ok) {
      console.log('HTTP Error:', res.status);
      // Response bodies can contain account information; report only the HTTP status.
    } else {
      const json = await res.json();
      console.log('Success!', Object.keys(json));
      console.log('is_super_admin:', json.profile?.is_super_admin);
    }
  } catch (err) {
    console.error('Fetch failed:', err.message);
  }
}

testAuthMe();
