import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = createClient(url, key);

// Create second user
const email2 = 'test.user4@example.com';
const password = 'TestPass123!';
const { data: userData2, error: userError2 } = await supabase.auth.admin.createUser({
  email: email2,
  password,
  email_confirm: true
});
if (userError2) console.log('Create user2 error:', userError2.message);
else {
  console.log('Created user2:', userData2.user?.id);
  
  // User 1 uploads a resume
  const user1Id = 'f444518b-970d-464f-bc45-aeeaa0246b7c';
  const resumeId = randomUUID();
  const storagePath = `${user1Id}/${resumeId}.pdf`;
  
  const { data: resumeData, error: resumeError } = await supabase
    .from('resumes')
    .insert({
      id: resumeId,
      user_id: user1Id,
      storage_path: storagePath,
      original_name: 'test.pdf',
      mime_type: 'application/pdf',
      status: 'uploaded',
      analysis_status: 'uploaded'
    })
    .select()
    .single();
  if (resumeError) console.log('Insert resume error:', resumeError.message);
  else console.log('Inserted resume:', resumeData.id);
  
  // Test storage - upload a dummy file first
  const dummyFile = new Blob(['test content'], { type: 'application/pdf' });
  const { error: uploadError } = await supabase.storage
    .from('resumes')
    .upload(storagePath, dummyFile);
  console.log('Storage upload:', uploadError ? uploadError.message : 'OK');
  
  // User 1 (with service role) can download
  const { data: file1, error: file1Error } = await supabase.storage
    .from('resumes')
    .download(storagePath);
  console.log('Service role storage download:', file1Error ? file1Error.message : 'OK');
  
  // User 2 with anon client tries to download (should fail due to RLS on storage)
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const anonClient = createClient(url, anonKey);
  const { data: session, error: sessionError } = await anonClient.auth.signInWithPassword({ email: email2, password });
  if (sessionError) console.log('User2 login error:', sessionError.message);
  else if (session.session) {
    // Use anonClient (which has user2's auth) to download
    const { data: file2, error: file2Error } = await anonClient.storage
      .from('resumes')
      .download(storagePath);
    console.log('User2 anonClient storage download:', file2Error ? file2Error.message : 'OK (SHOULD FAIL)');
  }
  
  // Also test signed URL for user 1
  const { data: signedUrl1, error: signedUrl1Error } = await supabase.storage
    .from('resumes')
    .createSignedUrl(storagePath, 60);
  console.log('User1 signed URL:', signedUrl1Error ? signedUrl1Error.message : 'OK');
  
  // Test signed URL for user 2 (should fail)
  const { data: signedUrl2, error: signedUrl2Error } = await anonClient.storage
    .from('resumes')
    .createSignedUrl(storagePath, 60);
  console.log('User2 signed URL:', signedUrl2Error ? signedUrl2Error.message : 'OK (SHOULD FAIL)');
}