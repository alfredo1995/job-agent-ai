// Varredura final das APIs autenticadas. Requer dev server em :3000.
import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'node:fs';
for (const line of readFileSync('.env.local','utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const url=process.env.NEXT_PUBLIC_SUPABASE_URL, anon=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, service=process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin=createClient(url,service,{auth:{persistSession:false}});
const ref=new URL(url).hostname.split('.')[0], cn='sb-'+ref+'-auth-token';
const email='jobagent.sweep.'+Date.now()+'@test.dev', pw='E2ePass123!';
const {data:cu,error:ce}=await admin.auth.admin.createUser({email,password:pw,email_confirm:true});
if(ce){console.log('createUser:',ce.message);process.exit(1)}
const c=createClient(url,anon,{auth:{persistSession:false}});
const {data:li}=await c.auth.signInWithPassword({email,password:pw});
const cookie=cn+'=base64-'+Buffer.from(JSON.stringify(li.session)).toString('base64url');
const H={'Content-Type':'application/json',cookie};
const get=(p)=>fetch('http://localhost:3000'+p,{headers:H});
const post=(p,b)=>fetch('http://localhost:3000'+p,{method:'POST',headers:H,body:JSON.stringify(b)});

const checks=[
 ['GET /api/health', ()=>get('/api/health')],
 ['GET /api/agent-config', ()=>get('/api/agent-config')],
 ['GET /api/agent-executions', ()=>get('/api/agent-executions')],
 ['GET /api/agent-email-logs', ()=>get('/api/agent-email-logs')],
 ['GET /api/agent-recruiter-contacts', ()=>get('/api/agent-recruiter-contacts')],
 ['GET /api/jobs/sources', ()=>get('/api/jobs/sources')],
 ['GET /api/jobs/search', ()=>get('/api/jobs/search?limit=5')],
 ['GET /api/applications', ()=>get('/api/applications')],
 ['GET /api/resumes', ()=>get('/api/resumes')],
 ['POST /api/agent-config', ()=>post('/api/agent-config',{desired_roles:['Developer'],min_match_score:60})],
 ['POST /api/agent-control on', ()=>post('/api/agent-control',{active:true})],
 ['POST /api/agent-control off', ()=>post('/api/agent-control',{active:false})],
 ['POST /api/agent-recruiter-contacts', ()=>post('/api/agent-recruiter-contacts',{email:'recrutador@empresa.com',name:'Recruiter'})],
];
for(const [name,fn] of checks){
  try{const r=await fn();const t=await r.text();console.log(`${r.status} ${name} :: ${t.slice(0,110)}`)}
  catch(e){console.log(`ERR  ${name} :: ${e.message}`)}
}
