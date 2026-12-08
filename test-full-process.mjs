import { createClient } from '@supabase/supabase-js';
import { processResume } from './src/modules/resume-manager/processing.js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(url, key);

const resumeId = 'dea807fb-1970-4289-a385-7d1af421fa70';
const userId = 'f444518b-970d-464f-bc45-aeeaa0246b7c';

console.log('Testing processResume synchronously...');
processResume(supabase, resumeId, userId).then(result => {
  console.log('Result:', JSON.stringify(result, null, 2));
  
  // Check what was persisted
  return supabase.from('resume_profiles').select('*').eq('resume_id', resumeId).eq('user_id', userId);
}).then(({ data, error }) => {
  if (error) console.log('Profile query error:', error.message);
  else console.log('Persisted profile:', data);
  
  return supabase.from('resume_experiences').select('*').eq('resume_id', resumeId).eq('user_id', userId);
}).then(({ data, error }) => {
  if (error) console.log('Experiences query error:', error.message);
  else console.log('Persisted experiences:', data);
  
  return supabase.from('resume_skills').select('*').eq('resume_id', resumeId).eq('user_id', userId);
}).then(({ data, error }) => {
  if (error) console.log('Skills query error:', error.message);
  else console.log('Persisted skills:', data);
  
  return supabase.from('resume_education').select('*').eq('resume_id', resumeId).eq('user_id', userId);
}).then(({ data, error }) => {
  if (error) console.log('Education query error:', error.message);
  else console.log('Persisted education:', data);
  
  return supabase.from('resume_processing_logs').select('*').eq('resume_id', resumeId).eq('user_id', userId);
}).then(({ data, error }) => {
  if (error) console.log('Logs query error:', error.message);
  else console.log('Processing logs:', data);
}).catch(err => {
  console.log('Error:', err.message);
});