# Configuração das integrações — Etapa 2

Este documento descreve a configuração manual necessária para validar a Etapa 2. Não inclua credenciais neste repositório.

## 1. Supabase

1. Crie um projeto no Supabase.
2. Use a região mais próxima dos usuários.
3. Copie Project URL e Publishable Key em Settings > API.
4. Configure as mesmas URL e chave como variáveis públicas (não são secrets):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
5. A chave de servidor `SUPABASE_SERVICE_ROLE_KEY` é secreta e deve existir apenas no backend local e como Worker Secret na Cloudflare. Nunca a use no frontend.

### Ambiente local

- `npm run dev` (Next.js): use `.env.local`.
- Runtime local Cloudflare (`npm run dev:vinext`): use `.dev.vars` para secrets e variáveis locais compatíveis com o runtime. Esse arquivo está ignorado pelo Git; não o compartilhe nem o versione.
- O SDK do Inngest usa o Dev Server quando `NODE_ENV=development`; em produção exige o Signing Key e comunica-se com a nuvem.
- `.env.example` é apenas um modelo; não preencha nem versione credenciais nele.
- `OPENAI_API_KEY` e `BRAVE_SEARCH_API_KEY` não são necessárias para a Etapa 2 e não devem ser configuradas para estes testes.

### Migrations

Execute em ordem no SQL Editor:

1. `supabase/migrations/20261206000000_foundation.sql`
2. `supabase/migrations/20261206010000_resume_intelligence.sql`

Confirme antes da segunda migration que o banco não possui dados conflitantes. Não execute em produção sem backup.

### Auth

1. Em Authentication > Providers, habilite Email/Password.
2. Configure a URL do site e Redirect URLs permitidas.
3. Para produção, configure SMTP próprio ou mantenha os limites do envio gratuito do Supabase.

### Storage

1. Confirme o bucket privado `resumes`.
2. Confirme que a pasta inicial corresponde ao UUID do usuário.
3. Teste que o usuário A não consegue listar ou baixar arquivos do usuário B.
4. Signed URLs expiram em 60 segundos.

## 2. Groq

1. Crie uma conta e uma API key no Groq.
2. Configure `GROQ_API_KEY` como secret no ambiente do backend.
3. Opcionalmente configure `GROQ_MODEL` como variável não secreta; o padrão no código é `llama-3.3-70b-versatile`.
4. Não coloque a chave em `NEXT_PUBLIC_*`.
5. Sem a chave, a extração continua disponível e o perfil fica em `needs_configuration`.
6. Confirme no painel da Groq a disponibilidade e os limites atuais do modelo antes do teste. O modelo/cota não foram validados remotamente.

## 3. Inngest

1. Crie um aplicativo Inngest.
2. Obtenha `INNGEST_EVENT_KEY` e `INNGEST_SIGNING_KEY` no ambiente do app Inngest; ambas são secrets do backend.
3. Registre/sincronize o endpoint `/api/inngest` apontando para o endereço do ambiente que será validado.
4. Configure as duas keys no ambiente local e como Worker Secrets na Cloudflare.
5. Mantenha `SUPABASE_SERVICE_ROLE_KEY` como secret somente no runtime backend que executa as funções.
6. Confirme no painel a sincronização das funções `resume-process-requested`, `resume-recovery` e `foundation-heartbeat` antes de enviar eventos.

## 4. Cloudflare Workers

1. Autentique o Wrangler.
2. No Worker `job-agent-ai`, configure como **vars não secretas**:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `GROQ_MODEL` (opcional)
3. Configure como **Worker Secrets**:
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `GROQ_API_KEY`
   - `INNGEST_EVENT_KEY`
   - `INNGEST_SIGNING_KEY`
4. Confirme o binding KV `VINEXT_KV_CACHE`, declarado em `cloudflare.config.ts`; ele é um recurso configurado no Worker, não uma variável de ambiente a copiar.
5. Execute `npm run build:vinext` e o dry-run de deploy.
6. Faça deploy somente após autorização explícita e teste `/api/health`, `/api/inngest` e `/api/resumes` no endereço publicado.

## 5. Validação manual recomendada

1. Criar usuário A e usuário B.
2. Fazer login como A e enviar PDF real.
3. Confirmar upload privado em `resumes/<uuid-a>/`.
4. Confirmar que B recebe 404 ao acessar o ID de A.
5. Reprocessar o currículo.
6. Com Groq configurada, confirmar perfil estruturado e consumo registrado.
7. Editar e excluir o currículo.
8. Confirmar exclusão do arquivo no Storage e registros relacionados no banco.
9. Interromper uma tarefa e aguardar o ciclo de recuperação de 30 minutos.

As verificações acima são testes de integração real e exigem serviços, credenciais e um Worker configurado. Não as considere aprovadas com base apenas em build ou testes unitários. Não envie um currículo à Groq sem consentimento explícito para processar o conteúdo nesse provedor.

## Limites gratuitos

- Supabase Free: database, Storage, Auth e projeto sujeito aos limites atuais.
- Groq: cota gratuita variável; não exceda sem autorização.
- Inngest: plano gratuito sujeito aos limites publicados pelo serviço.
- Cloudflare Workers: execução, CPU, memória e requisições sujeitas ao plano gratuito.
