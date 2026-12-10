# Configuração das Integrações — Etapa 2

Este documento descreve a configuração manual necessária para validar a Etapa 2. Não inclua credenciais neste repositório.

---

## Visão Geral das Variáveis de Ambiente

| Variável | Obrigatória | Onde Configurar | Descrição |
|----------|-------------|-----------------|-----------|
| `NEXT_PUBLIC_SUPABASE_URL` | Sim | `.env.local`, `.dev.vars`, Cloudflare Vars | URL do projeto Supabase (ex: `https://xxxx.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Sim | `.env.local`, `.dev.vars`, Cloudflare Vars | Chave pública (anon) do Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | Sim | `.env.local`, `.dev.vars`, **Cloudflare Secrets** | Chave de serviço (admin) - **SECRETA** |
| `INNGEST_EVENT_KEY` | Sim | `.env.local`, `.dev.vars`, **Cloudflare Secrets** | Event Key do app Inngest - **SECRETA** |
| `INNGEST_SIGNING_KEY` | Sim | `.env.local`, `.dev.vars`, **Cloudflare Secrets** | Signing Key do app Inngest - **SECRETA** |
| `GROQ_API_KEY` | Sim | `.env.local`, `.dev.vars`, **Cloudflare Secrets** | API Key da Groq - **SECRETA** |
| `GROQ_MODEL` | Não | `.env.local`, `.dev.vars`, Cloudflare Vars | Modelo Groq (padrão: `openai/gpt-oss-120b`) |
| `JINA_API_KEY` | Não | `.env.local`, `.dev.vars`, **Cloudflare Secrets** | Jina Reader — fallback de discovery quando fontes bloqueiam IPs de datacenter (ex.: HTTP 429). Sem a key, discovery usa apenas fetch direto. - **SECRETA** |
| `BRAVE_SEARCH_API_KEY` | Não | `.env.local`, `.dev.vars`, Cloudflare Secrets | Brave Search — provider premium opcional; sem a key usa feeds gratuitos (WWR, Remotive, Himalayas, RemoteOK) |
| `RESEND_API_KEY` | Não | `.env.local`, `.dev.vars`, **Cloudflare Secrets** | Resend — envio real de e-mails (free: 100/dia). Sem a key, provider fica em NoOp. - **SECRETA** |
| `RESEND_FROM_EMAIL` | Não | `.env.local`, `.dev.vars`, Cloudflare Vars | Remetente verificado no Resend (ex.: `candidatura@seudominio.com`) |
| `RESEND_FROM_NAME` | Não | `.env.local`, `.dev.vars`, Cloudflare Vars | Nome do remetente (padrão: `Job Agent AI`) |

**Regra de ouro:** Nunca use prefixo `NEXT_PUBLIC_` para secrets. Secrets vão apenas no backend (`.env.local`, `.dev.vars`, Cloudflare Secrets). Variáveis públicas (`NEXT_PUBLIC_*`) podem ir no frontend.

---

## 1. Supabase

### 1.1 Criar Projeto
1. Acesse https://supabase.com/dashboard
2. Clique em "New Project"
3. Escolha organização, nome do projeto, senha do banco e região (preferencialmente próxima aos usuários)
4. Aguarde a criação (2-3 minutos)

### 1.2 Obter Credenciais
Em **Settings > API**:
- **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
- **Publishable Key** (anon/public) → `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- **Service Role Key** (secret) → `SUPABASE_SERVICE_ROLE_KEY`

> ⚠️ A **Service Role Key** tem acesso total ao banco. Nunca a exponha no frontend. Use apenas em:
> - `.env.local` (Next.js server-side)
> - `.dev.vars` (Cloudflare local dev)
> - Cloudflare Worker **Secrets**

### 1.3 Configurar Autenticação
Em **Authentication > Providers**:
1. Habilite **Email/Password**
2. Em **Authentication > URL Configuration**:
   - **Site URL**: `http://localhost:3000` (dev) ou sua URL de produção
   - **Redirect URLs**: `http://localhost:3000/**`, `https://seu-dominio.com/**`
3. Para produção: configure SMTP próprio em **Authentication > SMTP Settings** ou mantenha limites do envio gratuito

### 1.4 Executar Migrations
No **SQL Editor**, execute **em ordem**:

1. `supabase/migrations/20261206000000_foundation.sql`
   - Cria tabelas: `profiles`, `resumes`, `resume_profiles`, `job_sources`, `jobs`, `processing_tasks`, `processing_logs`, `application_records`
   - Habilita RLS em tabelas pessoais
   - Cria bucket `resumes` (privado) e policies de Storage
   - Trigger `handle_new_user` para criar profile automático

2. `supabase/migrations/20261206010000_resume_intelligence.sql`
   - Adiciona colunas em `resumes`: `extracted_text`, `analysis_status`, `analysis_error`, `processed_at`, `reprocessing_count`
   - Adiciona colunas em `resume_profiles`: `extraction_text_hash`, `manual_edits`
   - Adiciona `user_id`, `resume_id` em `processing_tasks`
   - Cria tabelas normalizadas: `resume_experiences`, `resume_skills`, `resume_education`, `resume_learning`, `resume_languages`, `resume_processing_logs`
   - Habilita RLS em todas as novas tabelas
   - Índices de performance

> ⚠️ Confirme antes da segunda migration que o banco não possui dados conflitantes. Não execute em produção sem backup.

### 1.5 Validar Storage
Em **Storage > Buckets**:
1. Confirme que o bucket `resumes` existe e é **privado** (public = false)
2. A estrutura de pastas é: `resumes/<user-uuid>/<resume-id>.pdf|docx`
3. As policies garantem que usuário A não acesse arquivos do usuário B

### 1.6 Testar Localmente
```bash
# 1. Configure .env.local com as 3 variáveis Supabase
# 2. Inicie o servidor Next.js
npm run dev
# 3. Acesse http://localhost:3000
# 4. Crie conta (signup) e faça login
# 5. Verifique se o profile foi criado em Authentication > Users e em Table Editor > profiles
```

---

## 2. Groq

### 2.1 Criar Conta e API Key
1. Acesse https://console.groq.com/
2. Crie conta ou faça login
3. Vá em **API Keys** > **Create API Key**
4. Nome sugerido: `job-agent-ai`
5. Copie a key (só mostrada uma vez)

> ⚠️ A key compartilhada anteriormente **precisa ser rotacionada**. Crie uma nova e revogue a antiga.

### 2.2 Configurar Variável
- `GROQ_API_KEY` → a key criada acima
- `GROQ_MODEL` (opcional) → `openai/gpt-oss-120b` (padrão no código)

### 2.3 Verificar Limites
No painel da Groq, confira:
- Modelos disponíveis
- Cota gratuita atual (requests/minuto, tokens/minuto)
- O modelo `openai/gpt-oss-120b` está disponível no plano gratuito

### 2.4 Testar Localmente
```bash
# 1. Adicione GROQ_API_KEY no .env.local
# 2. Reinicie npm run dev
# 3. Faça upload de um currículo PDF/DOCX real
# 4. Clique em "Reprocessar" ou aguarde o processamento automático
# 5. Verifique se o perfil estruturado aparece no dashboard
# 6. No painel Groq, confira o consumo em "Usage"
```

> ⚠️ Não envie currículos à Groq sem consentimento explícito para processar o conteúdo nesse provedor.

---

## 3. Inngest

### 3.1 Criar Aplicativo
1. Acesse https://app.inngest.com/
2. Clique em "Create App"
3. Nome: `job-agent-ai`
4. Framework: "Next.js"
5. Copie as chaves geradas:
   - **Event Key** → `INNGEST_EVENT_KEY`
   - **Signing Key** → `INNGEST_SIGNING_KEY`

### 3.2 Configurar Variáveis
- `INNGEST_EVENT_KEY` → Event Key do app
- `INNGEST_SIGNING_KEY` → Signing Key do app

Ambas são **SECRETS** - configure apenas no backend.

### 3.3 Registrar Endpoint
No painel do app Inngest, em **Settings > Sync**:
- **Sync URL**: `http://localhost:3000/api/inngest` (dev local)
- Em produção: `https://seu-worker.workers.dev/api/inngest` ou seu domínio customizado

> O endpoint `/api/inngest` já está implementado em `src/app/api/inngest/route.ts` e registra 3 funções:
> - `foundationHeartbeat` (cron daily)
> - `processResumeRequested` (event-driven)
> - `recoverInterruptedResumes` (cron a cada 30 min)

### 3.4 Sincronizar Funções
1. Com o servidor local rodando (`npm run dev`), clique em **Sync** no painel Inngest
2. Confirme que as 3 funções aparecem sincronizadas
3. Teste enviando um evento manual em **Functions > processResumeRequested > Test**

### 3.5 Testar Localmente
```bash
# 1. Configure INNGEST_EVENT_KEY e INNGEST_SIGNING_KEY no .env.local
# 2. Inicie o Inngest Dev Server (em terminal separado):
npx inngest-cli@latest dev -u http://localhost:3000/api/inngest
# 3. Inicie o Next.js: npm run dev
# 4. Faça upload de currículo e clique "Reprocessar"
# 5. No Inngest Dev Server, veja a execução da função processResumeRequested
# 6. Teste recuperação: interrompa uma tarefa e aguarde o cron de 30 min (ou force via painel)
```

---

## 4. Cloudflare Workers

### 4.1 Autenticar Wrangler
```bash
npx wrangler login
# Ou use token: CLOUDFLARE_API_TOKEN com permissões Workers + KV
```

### 4.2 Verificar KV Namespace
O binding `VINEXT_KV_CACHE` já está criado e configurado:
- ID: `a68cc184af4b4b8cb026ab073fc1d96c`
- Declarado em `cloudflare.config.ts` linha 16
- Não precisa recriar

```bash
# Verificar:
npx wrangler kv namespace list
# Deve mostrar VINEXT_KV_CACHE com o ID acima
```

### 4.3 Configurar Variáveis no Worker
No painel Cloudflare > Workers & Pages > `job-agent-ai` > Settings > Variables:

**Vars (não secretas):**
| Nome | Valor |
|------|-------|
| `NEXT_PUBLIC_SUPABASE_URL` | URL do Supabase |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable Key |
| `GROQ_MODEL` | `openai/gpt-oss-120b` (opcional) |

**Secrets:**
| Nome | Valor |
|------|-------|
| `SUPABASE_SERVICE_ROLE_KEY` | Service Role Key |
| `GROQ_API_KEY` | Groq API Key |
| `INNGEST_EVENT_KEY` | Inngest Event Key |
| `INNGEST_SIGNING_KEY` | Inngest Signing Key |
| `JINA_API_KEY` | Jina Reader API Key (opcional, fallback de discovery) |
| `RESEND_API_KEY` | Resend API Key (opcional, envio real de e-mails) |

> Use `npx wrangler secret put NOME_DA_SECRET` para cada secret, ou configure via painel.
>
> **Estado atual (2026-12-10):** todas as variáveis já estão configuradas como secrets no Worker `job-agent-ai` e o app Inngest `job-agent-ai` está sincronizado com `https://job-agent-ai.alfredogomes1995.workers.dev/api/inngest`. Para re-sincronizar após mudança nas functions: `POST https://api.inngest.com/v2/apps/job-agent-ai/syncs` com `Authorization: Bearer $INNGEST_SIGNING_KEY` e body `{"url":"https://job-agent-ai.alfredogomes1995.workers.dev/api/inngest"}`.

### 4.4 Desenvolvimento Local com Cloudflare
```bash
# 1. Crie .dev.vars baseado no template (já existe no repo)
# 2. Preencha TODAS as variáveis (incluindo secrets)
# 3. Inicie o ambiente Cloudflare local:
npm run dev:vinext
# Roda em http://localhost:3001 (porta padrão do vite dev)
```

> O `.dev.vars` é lido automaticamente pelo `@cloudflare/vite-plugin` e pelo `vinext-cloudflare`.

### 4.5 Build e Dry-run
```bash
# Build para Cloudflare
npm run build:vinext

# Dry-run de deploy (valida sem publicar)
npx vinext-cloudflare deploy --dry-run
```

### 4.6 Deploy em Produção
**Somente após:**
- ✅ Testes locais passando com credenciais reais
- ✅ Validação ponta a ponta da Etapa 2
- ✅ Autorização explícita para deploy

```bash
# Deploy para produção
npm run deploy:vinext
# Ou: npx vinext-cloudflare deploy

# Pós-deploy: teste os endpoints no worker publicado
# - https://job-agent-ai.<subdomain>.workers.dev/api/health
# - https://job-agent-ai.<subdomain>.workers.dev/api/inngest
# - https://job-agent-ai.<subdomain>.workers.dev/api/resumes
```

> ⚠️ Não faça deploy sem autorização. O plano gratuito tem limites de execução, CPU, memória e requisições.

---

## 5. Brave Search API (Não usado na Etapa 2)

Preparado para Etapa 3 (descoberta de vagas).
- Crie conta em https://brave.com/search/api/
- Obtenha API Key
- Configure `BRAVE_SEARCH_API_KEY` quando necessário

---

## 6. OpenAI (Não usado na Etapa 2)

A Etapa 2 usa **apenas Groq**. OpenAI é fallback futuro.
- Não configure `OPENAI_API_KEY` para testes da Etapa 2

---

## 7. Validação Manual Completa (Checklist)

Execute **após** configurar todas as credenciais acima:

### 7.1 Autenticação e Isolamento
- [ ] Criar usuário A e usuário B (signup)
- [ ] Login como A, enviar PDF real
- [ ] Confirmar upload em `Storage > resumes > <uuid-A>/`
- [ ] Login como B, tentar acessar ID do currículo de A → deve retornar 404
- [ ] Verificar RLS: `SELECT * FROM resumes WHERE user_id = '<uuid-B>'` não retorna currículo de A

### 7.2 Processamento de Currículo
- [ ] Upload PDF → status `uploaded`
- [ ] Clique "Reprocessar" → status `queued` → `extracting` → `interpreting` → `completed`
- [ ] Verificar texto extraído em `resumes.extracted_text`
- [ ] Verificar perfil estruturado em `resume_profiles.structured_profile`
- [ ] Verificar tabelas normalizadas: `resume_experiences`, `resume_skills`, etc.
- [ ] Verificar log em `resume_processing_logs` com `provider: groq`, `model`, `usage`

### 7.3 Edição e Exclusão
- [ ] Editar perfil JSON no dashboard → "Salvar alterações" → `manual_edits = true`
- [ ] Excluir currículo → arquivo removido do Storage + registros cascade no banco

### 7.4 Recuperação de Falhas
- [ ] Interromper processamento (ex: derrubar rede ou kill no Inngest)
- [ ] Aguardar cron de 30 min (`recoverInterruptedResumes`)
- [ ] Verificar se tarefa foi reenfileirada e processada

### 7.5 Health Check
- [ ] `GET /api/health` retorna `supabase: "configured"`, `inngest: "configured"`

---

## 8. Limites Gratuitos (Resumo)

| Serviço | Limites Principais |
|---------|-------------------|
| **Supabase Free** | 500 MB DB, 1 GB Storage, 50k MAU Auth, projeto pausado após inatividade |
| **Cloudflare Workers Free** | 100k requests/dia, 10 ms CPU/request, 128 MB memória |
| **Inngest Free** | 100k function runs/mês, 100 cron jobs, 30 dias retenção |
| **Groq Free** | Cota variável por modelo; verifique painel atual |
| **Brave Search Free** | 2000 queries/mês (Etapa 3) |

Não exceda limites sem autorização. Não configure billing automático.

---

## 9. Arquivos de Configuração do Projeto

| Arquivo | Descrição |
|---------|-----------|
| `.env.example` | Template para `.env.local` (Next.js) |
| `.dev.vars` | Template para desenvolvimento Cloudflare local (gitignored) |
| `.env.local` | Credenciais reais locais (gitignored) |
| `cloudflare.config.ts` | Configuração tipada do Worker (bindings, secrets, vars) |
| `vite.config.ts` | Configuração Vite + vinext + Cloudflare plugin |
| `INTEGRATION_SETUP.md` | Este arquivo |
| `README.md` | Visão geral do projeto e comandos |

---

## 10. Próximos Passos

1. **Preencha `.env.local`** com credenciais Supabase, Groq, Inngest
2. **Preencha `.dev.vars`** com as mesmas credenciais (para `npm run dev:vinext`)
3. **Execute `npm run dev`** e valide Auth + Upload + Processamento
4. **Execute `npx inngest-cli dev`** e valide funções Inngest
5. **Execute `npm run dev:vinext`** e valide build Cloudflare local
6. **Após tudo validado**, configure secrets no Cloudflare Worker e faça deploy autorizado

**Não avance para a Etapa 3 antes de concluir e validar a Etapa 2 ponta a ponta.**