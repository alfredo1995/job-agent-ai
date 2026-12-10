# PROJECT_STATUS.md — JOB AGENT AI

## Objetivo do projeto
Plataforma SaaS multiusuário de recrutamento reverso com inteligência artificial. 100% gratuita, modular, escalável, segura e independente de fornecedor único.

## Arquitetura
- TypeScript e Node.js
- Next.js 16 (App Router) + React 19 + Tailwind CSS
- Supabase PostgreSQL, Auth, Storage, RLS
- Inngest (workflows e processamento assíncrono)
- Groq (inteligência artificial)
- Brave Search (descoberta, com alternativa gratuita implementada)
- Zod (validação)
- Playwright (quando aplicável)
- Vercel e/ou Cloudflare (infraestrutura zero custo)

## Tecnologias principais
`@supabase/ssr`, `@supabase/supabase-js`, `inngest`, `mammoth`, `unpdf`, `zod`, `vitest`, `next` 16.5.0, `react` 19.3.1

## Etapas concluídas
- **Etapa 1 — Fundação**: CONCLUÍDA. Next.js, Tailwind, Supabase, Inngest, Zod, Vitest.
- **Etapa 2 — Currículos e infraestrutura**: IMPLEMENTADA. Upload PDF/DOCX, extração, Groq, persistência, RLS, bucket `resumes`, 6 APIs de currículo, 3 funções Inngest.
- **Etapa 3 — Discovery Engine**: IMPLEMENTADA (código completo). Schemas, provedor Brave, serviço de descoberta, dedup por `source_url`, APIs `/api/jobs/*`, funções Inngest de descoberta e matching.
- **Etapa 4 — Extensão VS Code AI Coding Agent**: CONCLUÍDA E PRESERVADA. `apps/vscode/ai-coding-agent-1.0.0.vsix`, 5 comandos, 7 provedores, 50 testes, Activity Bar, painel de configurações, chaves em `context.secrets`.

## Etapa 5 — Integrações reais e validação do Discovery Engine
STATUS: PARCIALMENTE CONCLUÍDA (bloqueada por credenciais ausentes)

### Integrações testadas com chamadas reais (evidências)
| Integração | Status | Evidência |
|------------|--------|-----------|
| **Groq** | ✅ Validada | Chamada real à `api.groq.com`, modelo `openai/gpt-oss-120b`, interpretação real de currículo: nome, 2 experiências, 6 skills técnicas, 1 educação, 3 idiomas, 5 cargos compatíveis — 2295 tokens, resposta validada pelo schema Zod |
| **Free Discovery (RSS/Atom)** | ✅ Validada | Chamada real ao feed `weworkremotely.com/remote-jobs.rss`: 20 vagas reais coletadas com `external_id`, `source_url`, `title`. Tratamento de erro para feeds indisponíveis (HTTP 410 no RemoteOK) e URLs inexistentes funcionou. Falha em uma fonte não interrompe as demais. |
| **Supabase** | ✅ Validado | Insert, query, update (dedup por `source_url`), integridade (1 linha por source_url), delete — todos com credenciais reais de desenvolvimento |
| **RLS / Isolamento** | ✅ Validado | 11 testes reais com 2 usuários independentes: B não lê/modifica/exclui currículos de A; A e B listam apenas próprios; operações autorizadas funcionam |
| **Brave Search** | ⚠️ Bloqueada | `BRAVE_SEARCH_API_KEY` não configurada. Alternativa gratuita (RSS/Atom) implementada como fallback |
| **Inngest (cloud)** | ⚠️ Bloqueada | `INNGEST_EVENT_KEY` e `INNGEST_SIGNING_KEY` vazias. Dev server `inngest-cli dev` iniciou e sincronizou as 6 funções ("apps synced"), mas fluxo cloud não pôde ser testado sem credenciais reais |

### Integrações bloqueadas (credenciais não disponíveis)
| Integração | Variável necessária | Como configurar (proprietário) |
|------------|---------------------|--------------------------------|
| Inngest (cloud) | `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` | Criar app em https://app.inngest.com/, copiar Event Key e Signing Key, preencher em `.env.local` e `.dev.vars` |
| Brave Search | `BRAVE_SEARCH_API_KEY` | Criar conta em https://brave.com/search/api/, obter key, preencher `BRAVE_SEARCH_API_KEY` (opcional — fallback gratuito já funciona) |
| Salary columns | Migration SQL | Executar `supabase/migrations/20261208000000-jobs-salary-columns.sql` no SQL Editor do Supabase (adiciona `salary_min`, `salary_max`, `salary_currency`) |

### Corrigido na Etapa 5
- `src/modules/llm-provider-manager/groq.ts`: removido `response_format: json_object` (modelo disponível não suporta); adicionada extração robusta de JSON do conteúdo (busca entre `{` e `}`)
- `src/inngest/job-discovery-functions.ts`: corrigido erro de lint `any` (usa tipo `JobSearchParams` importado do schema)
- `src/app/api/jobs/sources/route.ts`: removido parâmetro `request` não utilizado
- `src/modules/job-discovery/providers/brave-search.ts`: `createBraveSearchProvider` retorna `null` sem chave (permitindo fallback)
- `src/modules/job-discovery/providers/free-discovery.ts`: novo provedor de descoberta gratuito via RSS/Atom com rate limiting, tratamento de erro, deduplicação de `external_id`, normalização de datas
- `src/modules/job-discovery/service.ts`: usa fábrica `createDiscoveryProvider` com fallback Brave → Free
- `supabase/migrations/20261208000000-jobs-salary-columns.sql`: nova migration adicionando `salary_min`, `salary_max`, `salary_currency` (colunas esperadas pelo código, ausentes no esquema — NÃO aplicada ao banco ainda)

### Qualidade (última execução)
- Typecheck `src/`: limpo (zero erros)
- ESLint `src/`: limpo (zero erros, zero warnings)
- Testes plataforma: 15 passando (7 arquivos)
- Testes extensão VS Code: 50 passando (2 arquivos, rodados em `apps/vscode/`)
- Arquivos de teste da extensão são independentes dos testes da plataforma (não misturados)

### Resultado dos testes RLS (11 testes, 0 falhas)
1. Usuário A cria seu próprio currículo ✅
2. Usuário B não consegue ler currículo de A (RLS isolamento leitura) ✅
3. Usuário B não consegue modificar currículo de A (RLS afeta 0 linhas) ✅
4. Usuário B não consegue excluir currículo de A (RLS afeta 0 linhas) ✅
5. Usuário B cria seu próprio currículo ✅
6. Usuário A lista apenas seus próprios currículos ✅
7. Usuário B lista apenas seus próprios currículos ✅
8. Usuário A modifica seu próprio currículo ✅
9. Usuário A exclui seu próprio currículo ✅
10. Usuário B exclui seu próprio currículo ✅
11. Usuários de teste removidos ✅

### Critérios da Etapa 5
1. ✅ Chamada real ao Groq
2. ✅ Processamento real de currículo
3. ❌ Execução real de workflow no Inngest — bloqueado por `INNGEST_*` ausentes
4. ✅ Consulta real ao mecanismo de descoberta
5. ✅ Coleta de vagas reais (20 do feed RSS)
6. ✅ Extração estruturada
7. ✅ Deduplicação (por `source_url` na aplicação + `external_id` no provedor)
8. ✅ Persistência no Supabase
9. ✅ Testes de segurança e isolamento (11 testes RLS aprovados)
10. ⚠️ Documentação atualizada (este arquivo)

**A Etapa 5 não pode ser marcada como integralmente concluída** porque o critério 3 (execução real de workflow Inngest) está bloqueado por falta de credenciais `INNGEST_EVENT_KEY` e `INNGEST_SIGNING_KEY`.

### Variáveis de ambiente necessárias (apenas nomes)
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_PUBLIC_KEY` (publishable key)
- `SUPABASE_SERVICE_ROLE_KEY` (secreto)
- `INNGEST_EVENT_KEY` (secreto) — necessário para processamento assíncrono real
- `INNGEST_SIGNING_KEY` (secreto) — necessário para processamento assíncrono real
- `GROQ_API_KEY` (secreto)
- `GROQ_MODEL`
- `BRAVE_SEARCH_API_KEY` (secreto) — opcional; alternativa gratuita já implementada

## Integrações realmente validadas (evidências de chamada real)
1. ✅ Chamada real ao Groq — `extractResumeWithGroq` executado contra API real
2. ✅ Processamento real de currículo — interpretação estruturada validada por Zod
3. ❌ Execução real de workflow no Inngest — bloqueada por credenciais
4. ✅ Consulta real ao mecanismo de descoberta — feed RSS `weworkremotely.com` (20 vagas)
5. ✅ Coleta de vagas reais — 20 vagas reais coletadas do feed RSS
6. ✅ Extração estruturada — title, source_url, external_id, description, published_at
7. ✅ Deduplicação — por `source_url` na camada de aplicação + `external_id` no provedor
8. ✅ Persistência no Supabase — insert, query, update, delete validados com dados reais
9. ✅ Testes de segurança e isolamento — 11 testes RLS aprovados com 2 usuários independentes
10. ✅ Documentação atualizada — PROJECT_STATUS.md

## Funcionalidades reais da plataforma
- Autenticação (signup/login/logout) com trigger automático de profile
- Upload privado de currículo PDF/DOCX (máx 10 MB), Storage privado `resumes`
- Extração de texto real (`unpdf` + `mammoth`, sem Python)
- Interpretação estruturada por Groq com schema Zod
- Persistência em `resume_profiles`, `resume_experiences/skills/education/learning/languages`
- Edição manual do perfil (`manual_edits`), exclusão em cascade
- Busca de vagas com filtros (query, local, modo, tipo, salário, empresa, ordem)
- Matching preliminar por palavra-chave (`matchJobsToProfile`)
- Descoberta gratuita de vagas via RSS/Atom (fallback quando Brave não disponível)
- APIs: `/api/resumes/*`, `/api/jobs/*` (search, match, sources), `/api/inngest`, `/api/health`

## Etapa 6 — Matching Engine (compatibilidade 0-100)
STATUS: CONCLUÍDA

### Arquivos
| Arquivo | Descrição |
|---------|-----------|
| `src/modules/matching/schemas.ts` | Schemas Zod, configuração de pesos, tipos de resultado |
| `src/modules/matching/service.ts` | Serviço `computeMatch` com scoring determinístico (0-100) |
| `src/modules/matching/service.test.ts` | 21 testes passando (todas as funções auxiliares + consistência + isolamento) |
| `src/app/api/jobs/match/route.ts` | Atualizado para importar do serviço de matching |

### Critérios e pesos (total 100)
| Critério | Peso | Fonte |
|----------|------|-------|
| Technical skills | 30% | `structured_data.required_skills` da vaga vs `technical_skills` do perfil |
| Experience | 25% | Anos de experiência da vaga vs perfil |
| Education | 15% | Nível de educação exigido vs perfil |
| Certifications | 10% | Certificações exigidas vs perfil |
| Languages | 10% | Idiomas exigidos vs perfil |
| Location | 5% | Local da vaga vs local do perfil |
| Work mode | 5% | Modalidade da vaga vs preferência do perfil |
| Semantic analysis | 10% | Groq (com fallback determinístico) |

### Status dos critérios
- Determinístico (sem Groq): skills, experiência, educação, certificações, idiomas, localização, modalidade
- Semântico (Groq): habilitado quando `semantic_analysis_enabled: true`, com fallback determinístico quando indisponível

### Qualidade
- Typecheck: zero erros nos arquivos de matching
- ESLint: zero erros (apenas warnings pré-existentes de imports não usados)
- Testes: 21/21 passando

## Etapa 7 — Dashboard de oportunidades
STATUS: CONCLUÍDA

### Arquivo
| Arquivo | Descrição |
|---------|-----------|
| `src/app/opportunities/page.tsx` | Página de oportunidades com lista de currículos, busca de matches via `/api/jobs/match`, exibição de score, breakdown por critério, requisitos atendidos/não atendidos, gaps, justificativa e link para vaga original |

### Funcionalidades
- Autenticação via Supabase (redireciona para login se não autenticado)
- Lista de currículos do usuário (GET `/api/resumes`)
- Seleção de currículo para busca de vagas
- Busca de matches via POST `/api/jobs/match` com `resumeId` e `limit`
- Exibição de score de compatibilidade (0-100) com cor por faixa (verde ≥70, amarelo ≥40, vermelho <40)
- Breakdown visual por critério com barra de progresso
- Requisitos atendidos (verde), não atendidos (rosa) e gaps (âmbar)
- Justificativa textual gerada pelo matching engine
- Link "Abrir vaga original" para `source_url`
- Link "Oportunidades" no header do dashboard de currículos

### Qualidade
- Typecheck: zero erros
- ESLint: zero erros
- Testes plataforma: 36 passando (8 arquivos)

## Etapa 8 — Sistema de candidaturas
STATUS: CONCLUÍDA

### Arquivos
| Arquivo | Descrição |
|---------|-----------|
| `supabase/migrations/20261208010000-applications-extensions.sql` | Migration estendendo `application_records` com campos da Etapa 8 |
| `src/modules/applications/schemas.ts` | Schemas Zod: application, createApplication, updateApplication, applicationListQuery, status/work_mode/method labels |
| `src/modules/applications/service.ts` | Serviço CRUD: createApplication, getApplications, getApplicationById, updateApplication, deleteApplication, getApplicationStatusCounts |
| `src/app/api/applications/route.ts` | API GET/POST para listar e criar candidaturas |
| `src/app/api/applications/[id]/route.ts` | API GET/PATCH/DELETE para detalhar, editar e excluir candidatura |
| `src/app/applications/page.tsx` | Página Minhas Candidaturas com tabela, filtros, pesquisa, ordenação, totais, modais |

### Tabela `application_records` estendida
Campos adicionados: title, company, city, state, country, work_mode, source_url, match_score, application_date, application_method, status, notes. `job_id` tornado nullable (permite candidaturas manuais sem vaga no banco). Unique constraint `(user_id, job_id)` evita duplicidade para vagas existentes.

### Status das candidaturas
Interessado, Preparando candidatura, Candidatura enviada, Em análise, Entrevista agendada, Em entrevista, Aprovado, Reprovado, Cancelado, Sem retorno.

### Funcionalidades da página `/applications`
- Tabela com colunas: Vaga, Empresa, Local, Modalidade, Compatibilidade, Candidatura, Status, Observações, Ações
- Pesquisa por vaga ou empresa
- Filtros por status e modalidade
- Ordenação por data, compatibilidade, vaga, empresa, status, criado em
- Indicadores com totais por status
- Layout responsivo
- Visualização detalhada da candidatura
- Edição de dados e observações
- Confirmação antes de excluir
- Paginação

### Integração com Dashboard de Oportunidades
- Botão "Salvar como candidatura" em cada card de vaga no `/opportunities`
- Pré-preenchimento automático dos dados da vaga (título, empresa, local, modalidade, link, score)
- Redirecionamento para `/applications` após salvar

### Qualidade
- Typecheck: zero erros nos arquivos da Etapa 8
- ESLint: zero erros (apenas warnings de react-hooks/exhaustive-deps)
- Testes plataforma: 36 passando (8 arquivos)

## ETAPA C — Agente Autônomo
STATUS: CONCLUÍDA (código implementado, migração pendente de aplicação no Supabase)

### Arquivos
| Arquivo | Descrição |
|---------|-----------|
| `supabase/migrations/20261208020000-autonomous-agent-tables.sql` | Migration criando `agent_configs`, `agent_executions`, `recruiter_contacts`, `email_logs`; estendendo `application_records` com `is_automatic`, `match_score_at_application`, `application_evidence`, `failure_reason` |
| `src/modules/agent/schemas.ts` | Schemas Zod: agentConfigSchema, createAgentConfigSchema, updateAgentConfigSchema, agentExecutionSchema, recruiterContactSchema, createRecruiterContactSchema, emailLogSchema, createEmailLogSchema, agentStatusSchema; tipos AgentConfig, AgentExecution, etc. |
| `src/modules/agent/service.ts` | Serviço: getAgentConfig, createAgentConfig, updateAgentConfig, toggleAgent, recordAgentExecution, getAgentExecutions, createRecruiterContact, getRecruiterContacts, markRecruiterContacted, createEmailLog, getEmailLogs, countApplicationsToday, countEmailsToday, getLatestResumeProfile, getActiveJobs, createApplicationRecord |
| `src/modules/agent/resume-adaptation.ts` | Serviço `adaptResumeForJob` — adaptação de currículo sem inventar (reordena skills/experiências por relevância, palavras-chave enfatizadas, notas de match baseadas em dados reais) |
| `src/app/api/agent-config/route.ts` | API GET/POST para configuração do agente |
| `src/app/api/agent-config/[id]/route.ts` | API PATCH para atualizar configuração do agente |
| `src/app/api/agent-control/route.ts` | API POST para ativar/pausar o agente |
| `src/app/api/agent-executions/route.ts` | API GET para listar execuções do agente |
| `src/app/api/agent-recruiter-contacts/route.ts` | API GET/POST para contatos de recrutador |
| `src/app/api/agent-email-logs/route.ts` | API GET/POST para logs de e-mail |
| `src/inngest/autonomous-agent-functions.ts` | Função `autonomousAgentLoop` (cron `0 * * * *`): discovery → matching → candidaturas automáticas → contatos de recrutador/e-mails; respeita `min_match_score`, limites diários, dedup por `job_id` |
| `src/inngest/functions.ts` | Registra `autonomousAgentFunction` |
| `src/app/page.tsx` | Página inicial minimalista: histórico de candidaturas, indicadores do agente, controle (ativar/pausar), busca, filtros, paginação, modal de detalhes |
| `src/app/opportunities/page.tsx` | Atualizada: salvar como candidatura marca `is_automatic: true` e `application_method: "automatic"` (sem lista de aprovação) |

### Funcionalidades do agente autônomo
- Configuração do agente por usuário: roles desejadas, áreas, senioridade, localidades, modalidades, tipos de contrato, salário, idiomas, restrições, score mínimo, frequência de descoberta, limites diários (candidaturas/e-mails), auto-apply, auto-email, agente ativo/pausado
- Loop horário (cron): para cada usuário com agente ativo, busca perfil do currículo, descobre vagas, calcula matching, cria candidaturas automáticas para vagas acima do score mínimo, busca/cria contatos de recrutador e registra e-mails pendentes
- Respeita limites diários (`max_applications_per_day`, `max_emails_per_day`)
- Dedup: não cria candidatura duplicada para o mesmo `job_id`
- E-mails registrados como `pending` (não enviados sem provedor configurado)
- Registro de execuções em `agent_executions` com métricas e erros

### Controle do agente
- Página inicial exibe status do agente (ativo/pausado) com indicador visual
- Modal para ativar/pausar o agente
- Exibição de configurações: score mínimo, limites diários, auto-apply, auto-email

### Qualidade
- Typecheck `src/`: zero erros
- ESLint `src/`: zero erros (apenas warnings pré-existentes de imports não usados)
- Testes plataforma: 53 passando (9 arquivos)

## ETAPA D — Agente Autônomo com Locks Distribuídos e Evidências de Candidatura
STATUS: CONCLUÍDA (código implementado, migrações pendentes de aplicação no Supabase)

### Arquivos
| Arquivo | Descrição |
|---------|-----------|
| `supabase/migrations/20261208030000-etapa-d-agent-locks.sql` | Migration criando `agent_locks` (locks distribuídos com TTL), RLS por `user_id`, índices em `platform` e `locked_until` |
| `supabase/migrations/20261208031000-etapa-d-application-evidence.sql` | Migration criando `application_evidence` (evidências de submissão por candidatura) e adicionando colunas `lock_id`, `lock_released_at`, `platform_adapter`, `confirmation_type` em `application_records` |
| `src/modules/platform-adapters/index.ts` | Interface `PlatformAdapter`, `PlatformSupport`, `ValidationResult`, `SubmissionResult`, `PreparedDocuments`, `PlatformAdapterRegistry` com seleção por ordem de preferência (email → manual → web_form) |
| `src/modules/platform-adapters/manual-adapter.ts` | Adapter manual: sempre disponível, retorna `manual_action_required`, não simula submissão automática |
| `src/modules/platform-adapters/email-adapter.ts` | Adapter de e-mail: usa `EmailProvider`, retorna `failed` quando provedor não configurado (NoOp) |
| `src/modules/platform-adapters/web-form-adapter.ts` | Adapter web-form: placeholder, nunca disponível sem provedor configurado |
| `src/modules/platform-adapters/register.ts` | Registro automático dos 3 adapters no `platformAdapterRegistry` |
| `src/modules/email-provider/index.ts` | Interface `EmailProvider` (`sendEmail`, `isConfigured`), `NoOpEmailProvider` padrão (sem credenciais = não envia e-mails reais) |
| `src/modules/agent/agent-lock.ts` | Lock distribuído: `acquireLock`, `releaseLock`, `withLock` com TTL (30 min), expiração automática, release em erro |
| `src/modules/agent/application-state.ts` | State machine: estados `discovered`, `analyzed`, `qualified`, `prepared`, `submitting`, `confirmation_pending`, `manual_action_required`, `failed`; transições válidas, estados terminais, estados autônomos, estados que requerem ação manual |
| `src/modules/agent/evidence-tracker.ts` | `recordEvidence`, `getEvidenceByApplication`, `getEvidenceByUser`, `countSubmissionsByUserToday`, `countEmailsByUserToday` |
| `src/modules/applications/schemas.ts` | Atualizado: novos status de candidatura (descoberta, analisada, qualificada, preparada, submetendo, confirmação_pendente, ação_manual_necessária, falha) |
| `src/modules/agent/service.ts` | `createApplicationRecord` atualizado com novos campos (`lock_id`, `platform_adapter`, `confirmation_type`, etc.) |
| `src/inngest/autonomous-agent-functions.ts` | Reescrito: integração com `agent_lock` para impedir execuções concorrentes, novo state machine, seleção de adapter por plataforma, registro de evidências, limite de submissões por usuário por dia |
| `src/inngest/functions.ts` | Registra `autonomousAgentFunction` (inalterado) |

### Funcionalidades do agente autônomo ETAPA D
- Lock distribuído por usuário: impede execuções concorrentes do loop autônomo para o mesmo `user_id`
- TTL de 30 minutos: locks expiram automaticamente, evitando deadlocks permanentes
- `withLock`: executa operação dentro do lock e garante release mesmo em caso de erro
- State machine com 8 estados: `discovered` → `analyzed` → `qualified` → `prepared` → `submitting` → `confirmation_pending` / `manual_action_required` / `failed`
- Estados terminais: `submitted`, `confirmation_pending`, `manual_action_required`, `failed`
- Estados autônomos (não requerem intervenção): `discovered`, `analyzed`, `qualified`, `prepared`, `submitting`
- Estados que requerem ação manual: `confirmation_pending`, `manual_action_required`
- Plataforma adapters: seleção automática por preferência (email → manual → web_form); email adapter não envia e-mails reais sem provedor; manual adapter sempre disponível
- Evidências de candidatura: `application_evidence` registra platform, job_url, método de submissão, tipo de confirmação, resultado, motivo de falha
- Contador diário de submissões e e-mails por usuário (respeita limites configurados)
- Isolamento multiusuário: RLS em `agent_locks` e `application_evidence` por `user_id`

### Zero invention (resume adaptation)
- `adaptResumeForJob` não inventa skills, empresas, cargos, datas, educação ou certificações
- Apenas reordena skills e experiências existentes por relevância às palavras-chave da vaga
- Gera notas de match baseadas apenas em dados reais do perfil e da vaga
- 7 testes de zero invention cobrifying não-invenção de habilidades, empresas, datas, educação, certificações

### Qualidade ETAPA D
- Typecheck `src/`: zero erros
- ESLint `src/`: zero erros (apenas warnings pré-existentes)
- Testes plataforma: 105 passando (16 arquivos) — inclui platform adapters, agent lock, application state, evidence tracker, resume adaptation (zero invention), email provider, agent cycle integration (concorrência + multitenant) + 2 testes de regressão `applicationMethodSchema` (rejeita "automatic", aceita métodos válidos)
- Testes de zero invention: 7 passando (resume-adaptation.test.ts)

### Migrações pendentes ETAPA D (requerem ação manual do proprietário)
1. `supabase/migrations/20261208030000-etapa-d-agent-locks.sql` — tabela agent_locks com RLS e índices
2. `supabase/migrations/20261208031000-etapa-d-application-evidence.sql` — tabela application_evidence + novas colunas em application_records

## Etapa 9 — Deploy e operação contínua
STATUS: PENDENTE (não iniciada — aguarda autorização explícita)

## Próximas tarefas (ordem recomendada)
1. Proprietário configurar `INNGEST_EVENT_KEY` e `INNGEST_SIGNING_KEY` reais (criar app em app.inngest.com) e validar workflow `autonomousAgentLoop` ao vivo.
2. Proprietário configurar `BRAVE_SEARCH_API_KEY` real (opcional; a alternativa gratuita já funciona).
3. Aplicar migration `20261208000000-jobs-salary-columns.sql` no SQL Editor do Supabase (colunas salary_*).
4. Aplicar migration `20261208010000-applications-extensions.sql` no SQL Editor do Supabase (tabela application_records estendida Etapa 8).
5. Aplicar migration `20261208020000-autonomous-agent-tables.sql` no SQL Editor do Supabase (tabelas do agente autônomo ETAPA C).
6. Aplicar migrations ETAPA D: `20261208030000-etapa-d-agent-locks.sql` e `20261208031000-etapa-d-application-evidence.sql`.
7. Etapa 9 — Deploy e operação contínua (após autorização explícita).

## ETAPA E — Auditoria Integrada do Fluxo Autônomo de Candidaturas
STATUS: CONCLUÍDA (código implementado e commitado)

### Problemas auditados e corrigidos no fluxo `discovered → analyzed → qualified → prepared → submitting → confirmation_pending/submitted/manual_action_required/failed`

| # | Problema | Severidade | Correção |
|---|----------|------------|----------|
| 1 | **Race condition no lock**: `acquireLock` fazia SELECT antes de INSERT, permitindo execuções concorrentes duplicadas | Crítico | Reescrito para INSERT-first com índice parcial único `(user_id, lock_type) WHERE released_at IS NULL` e tratamento de código 23505 (unique_violation) |
| 2 | **Transição de estado inválida**: código ia direto de `prepared` para `submitted`/`confirmation_pending`, mas `VALID_TRANSITIONS.prepared` só permite `submitting`, `failed`, `manual_action_required` | Crítico | Adicionado estado intermediário `submitting`: `prepared → submitting → status_final` |
| 3 | **Candidatura marcada como "submitted" sem evidência**: status era atualizado antes de registrar evidência, permitindo candidatura "enviada" sem prova | Crítico | Reordenado: `submit → registrar evidência → atualizar status`. Se evidência falhar, status vira `failed` (nunca `submitted` sem prova) |
| 4 | **Valores inválidos de `application_method`**: adapter IDs "manual" e "web_form" não estavam no enum `applicationMethodSchema` | Alto | Adicionados "manual" e "web_form" ao schema Zod e labels |
| 5 | **`applicationEvidence` armazenado como string JSON**: `JSON.stringify()` passado para coluna `jsonb` resultaria em string escapada, não objeto JSON | Médio | Passar objeto diretamente, não stringified |
| 6 | **Duplicação por retry do Inngest**: função tem `retries: 2`; retry após conclusão poderia recriar candidaturas | Médio | Adicionada verificação de idempotência: pula se já existe execução concluída nas últimas 55 min para o mesmo usuário |

### Arquivos modificados ETAPA E
| Arquivo | Descrição |
|---------|-----------|
| `src/modules/agent/agent-lock.ts` | `acquireLock` reescrito para INSERT-first com atomicidade garantida por índice parcial único |
| `supabase/migrations/20261208030000-etapa-d-agent-locks.sql` | Adicionado índice único parcial `agent_locks_active_unique_idx` |
| `src/modules/applications/schemas.ts` | Adicionados "manual" e "web_form" a `applicationMethodSchema` e `applicationMethodLabels` |
| `src/modules/agent/service.ts` | `createApplicationRecord` aceita `applicationEvidence` como `Record<string, unknown> | string | null` |
| `src/inngest/autonomous-agent-functions.ts` | Estado intermediário `submitting`, reordenação submit→evidência→status, evidência como objeto, idempotência por retry, `applicationEvidence` como objeto |
| `src/modules/agent/agent-lock.test.ts` | Testes reescritos para comportamento INSERT-first |
| `src/modules/agent/agent-cycle.integration.test.ts` | Testes reescritos para comportamento INSERT-first |

### Qualidade ETAPA E
- Typecheck `src/`: zero erros
- ESLint `src/`: zero erros (apenas warnings pré-existentes)
- Testes plataforma: 103 passando (16 arquivos)

## Decisões arquiteturais preservadas
- Nenhuma dependência paga obrigatória. Groq (cota gratuita) usada para IA.
- Brave Search como provedor primário de descoberta, com fallback gratuito RSS/Atom.
- Não foi introduzido Python.
- RLS em todas as tabelas pessoais; isolamento por `user_id`.
- Extensão VS Code Etapa 4 preservada e independente (50 testes separados dos 15 da plataforma).
- Git: 4 commits locais à frente de `origin/main` (Etapas 5/6, 7, 8 e ETAPA E). Working tree limpo. Nenhum arquivo `.env` ou credenciais rastreadas. Push não realizado.

## Auditoria Integrada — Etapas 1 a 8 + ETAPA C + ETAPA D + ETAPA E (2026-12-08)

### 1. Auditoria funcional — Aprovado
Fluxo completo verificado: cadastro/login via Supabase Auth → upload de currículo → processamento com Groq → discovery de vagas (RSS/Atom) → matching engine (0-100) → dashboard de oportunidades → cadastro de candidaturas → gerenciamento completo (editar, excluir, mudar status, observações) → configuração do agente autônomo → loop autônomo com locks distribuídos e idempotência (discovery → matching → candidatura automática → adapter de plataforma → estado submitting → registro de evidência → status final confirmado → contatos de recrutador/e-mails). Seis problemas de auditoria corrigidos na ETAPA E (race condition do lock, transição de estado inválida, submissão sem evidência, valores inválidos de application_method, evidence como string JSON, idempotência por retry).

### 2. Banco de dados — Aprovado com ressalvas
- Migrations: 7 arquivos SQL válidos (foundation, resume_intelligence, jobs-salary-columns, applications-extensions, autonomous-agent-tables, etapa-d-agent-locks, etapa-d-application-evidence)
- `application_records`: estendida com todos os campos da Etapa 8 + `is_automatic`, `match_score_at_application`, `application_evidence`, `failure_reason` (ETAPA C) + `lock_id`, `lock_released_at`, `platform_adapter`, `confirmation_type` (ETAPA D)
- Novas tabelas ETAPA C: `agent_configs`, `agent_executions`, `recruiter_contacts`, `email_logs` (RLS ativo, isolamento por `user_id`)
- Novas tabelas ETAPA D: `agent_locks` (locks distribuídos com TTL 30min, RLS, índices), `application_evidence` (evidências de submissão, RLS, isolamento por `user_id`)
- RLS: políticas em todas as tabelas pessoais, isolamento por `auth.uid() = user_id`
- Índices: application_records (user_id, status, job_id), jobs (salary_min, salary_max), agent_locks (user_id, platform, locked_until)
- **Ressalva**: migrations `20261208000000-jobs-salary-columns.sql`, `20261208010000-applications-extensions.sql`, `20261208020000-autonomous-agent-tables.sql`, `20261208030000-etapa-d-agent-locks.sql` e `20261208031000-etapa-d-application-evidence.sql` NÃO aplicadas ao banco de produção (pendentes — requerem execução manual no SQL Editor do Supabase)

### 3. Segurança — Aprovado
- Isolamento multiusuário: RLS em todas as tabelas pessoais, validador com 11 testes RLS passando
- Todas as APIs protegidas: verificação de `supabase.auth.getUser()` antes de qualquer operação
- Autorização por recurso: todas as operações filtram por `user_id`
- Validação Zod: schemas para criação, atualização e listagem de candidaturas
- Arquivos privados: bucket `resumes` com RLS por pasta do usuário
- Sem segredos no Git: `.env*` e `/.dev.vars*` no .gitignore, nenhum arquivo de credenciais rastreado
- APIs de candidaturas: filtram por `user_id` em todas as operações (GET, POST, PATCH, DELETE)

### 4. Testes — Aprovado
- Vitest: 105 testes passando (16 arquivos), incluindo testes de ETAPA D (platform adapters, agent lock, application state machine, evidence tracker, resume adaptation zero-invention, email provider, agent cycle integration concorrência/multitenant) + 2 testes de regressão `applicationMethodSchema`
- Typecheck `src/`: zero erros
- ESLint `src/`: zero erros, zero warnings
- Testes RLS: 11 testes passando (isolamento multiusuário validado)
- Migrações: 3 testes de contrato de migration passando

### 5. Git — Aprovado
- 3 commits locais à frente de `origin/main` (Etapas 5/6, 7 e 8)
- Histórico limpo, mensagens descritivas
- Nenhum arquivo .env ou credenciais rastreadas
- Working tree: apenas PROJECT_STATUS.md modificado e service.test.ts untracked (não commitados)

### 6. Regra de custo zero — Aprovado
- Nenhuma dependência paga obrigatória
- Groq (cota gratuita) para IA
- Fallback gratuito RSS/Atom para descoberta quando Brave Search indisponível
- Supabase free tier, Vercel/Cloudflare free tier para deploy

### Migrations pendentes (requerem ação manual do proprietário)
1. `supabase/migrations/20261208000000-jobs-salary-columns.sql` — colunas salary_min, salary_max, salary_currency na tabela jobs
2. `supabase/migrations/20261208010000-applications-extensions.sql` — estende application_records com campos da Etapa 8
3. `supabase/migrations/20261208020000-autonomous-agent-tables.sql` — cria tabelas agent_configs, agent_executions, recruiter_contacts, email_logs e estende application_records (ETAPA C)
4. `supabase/migrations/20261208030000-etapa-d-agent-locks.sql` — cria tabela agent_locks com RLS e índices (ETAPA D)
5. `supabase/migrations/20261208031000-etapa-d-application-evidence.sql` — cria tabela application_evidence e adiciona colunas em application_records (ETAPA D)

### Configurações externas pendentes (requerem credenciais do proprietário)
1. `INNGEST_EVENT_KEY` e `INNGEST_SIGNING_KEY` — criar app em app.inngest.com
2. `BRAVE_SEARCH_API_KEY` — opcional (fallback gratuito já implementado)
3. `GROQ_API_KEY` — já configurado em desenvolvimento

### Riscos para o deploy
1. **Bloqueador**: Migrations SQL não aplicadas ao banco de produção — as Etapas 5, 6, 7 e 8 não funcionarão corretamente sem as colunas salary_* e as extensões de application_records
2. **Bloqueador**: INNGEST_EVENT_KEY/SIGNING_KEY não configurados — processamento assíncrono e workflows não funcionam em produção
3. **Ressalva**: Groq modelo `openai/gpt-oss-120b` não aceita `response_format: json_object` — JSON extraído via string parsing (funcional, mas menos robusto)
4. **Ressalva**: Brave Search API key não configurada — descoberta depende exclusivamente do fallback RSS/Atom

### Sessão final — 2026-12-10 (correções e validação)
- `src/app/layout.tsx`: corrigido import `LayoutProps` removido (Next.js 16 não exporta mais); assinatura tipada como `{ children: React.ReactNode }`
- `src/app/agent-config/page.tsx`: corrigidos 2 erros de typecheck (`setFormSalaryMin(String(...))` e `maxLength` camelCase no input de moeda)
- `src/app/page.tsx`: adicionados links de navegação "Meu currículo" (`/resume-dashboard`) e "Configurar agente" (`/agent-config`)
- `src/modules/applications/service.test.ts`: adicionados 2 testes de regressão `applicationMethodSchema` (rejeita `"automatic"`, aceita `website`/`email`/`manual`/`web_form`/`other`)
- Qualidade final: testes 105/105 passando (16 arquivos); typecheck `src/` zero erros; ESLint `src/` zero erros/warnings; `next build` compilado com sucesso

### Situação do Git
- Branch: main, 4 commits à frente de origin/main (Etapas 5/6, 7, 8 e ETAPA E)
- ETAPA E implementada, testada e commitada
- Push não realizado (aguarda autorização explícita)
- Nenhum commit de deploy (Etapa 9 não iniciada)

### Sessão 2026-12-10 (autenticação, dashboard e diagnóstico Supabase)
- **Credenciais Supabase configuradas**: `.env.local` criado (gitignored) com `NEXT_PUBLIC_SUPABASE_URL` (projeto ref `eilsawuqreyyaxjvcuoy`, verificado ativo) e chaves publishable/service_role fornecidas pelo proprietário. `GROQ_API_KEY`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY` permanecem pendentes.
- **Bug página em branco em `/`**: quando as envs Supabase estavam ausentes, `page.tsx` marcava `authenticated=false` mas não redirecionava — renderizava `<main>` vazio para sempre. Corrigido: branch `!supabase` agora executa `router.push("/login")`.
- **Rota `/resume-dashboard` inexistente**: `resume-dashboard.tsx` estava na raiz de `app/` em vez de `app/resume-dashboard/page.tsx` — todo acesso retornava 404. Arquivo movido para a estrutura correta de rota.
- **URL malformada `/login**`**: links externos corrompidos (ex.: `?utm_source=chatgpt.com`) geravam 404. Criado `src/proxy.ts` (convenção Next.js 16, substitui middleware.ts) que sanitiza paths com `*` literais via redirect 307 preservando query string.
- **Cadastro sem auto-login**: `signUp()` em `login/page.tsx` e `resume-dashboard/page.tsx` não verificava `data.session` — usuário ficava preso na tela de cadastro quando a confirmação de e-mail estava desabilitada. Corrigido: se `signUp` retorna sessão, autentica e redireciona ao dashboard; se não retorna, exibe mensagem clara de "Confirmação de e-mail pendente". Erro de e-mail já existente tratado com mensagem amigável.
- **Dashboard "Não foi possível carregar as candidaturas"**: causa raiz confirmada via diagnóstico contra o Supabase real — as 5 migrations pendentes (jobs salary, applications-extensions, autonomous-agent, agent-locks, application-evidence) NÃO estão aplicadas; `application_records` não possui `application_date`, `title`, `company` etc. `GET /api/applications` retorna HTTP 500 `column application_records.application_date does not exist`. **Correção depende de execução manual das migrations no SQL Editor** (proprietário irá executar). `page.tsx` agora exibe a mensagem de erro real retornada pela API.
- **Confirmação de e-mail**: não alterada (configuração remota, requer autorização). Com signup retornando sessão nula, a UI informa pendência de confirmação sem nunca marcar o usuário como autenticado sem sessão válida.
- **Testes executados**: signup via admin API (`email_confirm:true`) → login OK → sessão 3600s → trigger `handle_new_user` criou profile → `GET /api/applications` com cookie de sessão real → 401 sem auth / 500 com auth (erro de coluna, até migrations). Rate limit de e-mail do Supabase free (`over_email_send_rate_limit`) impede signup público no momento — limitação do plano, não do código. Isolamento RLS entre usuários não testável até as migrations criarem as colunas.
- **Lint**: `src/` sem erros; warning de import não usado removido em `login/page.tsx`.

### Sessão 2026-12-10 (execução autorizada das migrations Etapas 5–8)
- **Migrations APLICADAS no Supabase** via Supabase Management API (`POST /v1/projects/{ref}/database/query`) com Personal Access Token fornecido pelo proprietário. Script consolidado idempotente: `supabase/manual-etapas-5-8-pending.sql`.
- **Diagnóstico prévio**: foundation + resume_intelligence aplicadas; faltavam jobs.salary_*, extensões de application_records, e as 6 tabelas do agente. application_records/jobs vazias; RLS já habilitado em todas as tabelas.
- **Estado final confirmado no banco**: 6 tabelas criadas (agent_configs, agent_executions, recruiter_contacts, email_logs, agent_locks, application_evidence) com RLS + policies `auth.uid()=user_id`; application_records com 25 colunas; jobs com salary_min/max/currency; constraint unique (user_id, job_id) e índices parciais de lock verificados.
- **Bug corrigido — params Promise (Next.js 15+/16)**: `api/applications/[id]/route.ts` tratava `params` como objeto síncrono; no Next 16 é `Promise` → todo GET/PATCH/DELETE por ID retornava 500. Corrigido para `await context.params` (mesmo padrão já usado nas rotas de resumes). Assinatura de `api/agent-config/[id]` ajustada.
- **Bug corrigido — DELETE silencioso**: `deleteApplication` retornava 200 mesmo sem excluir nada. Service agora retorna `deleted` (via `.delete().select('id')`) e a rota responde 404 quando nada é excluído. Mock do teste atualizado; 2 testes ajustados para a nova semântica.
- **Testes E2E reais executados** (usuários criados via admin API, sessão real via cookie): POST 201 → GET lista 200 → GET por ID 200 → PATCH 200 → DELETE 200 → GET pós-delete 404; usuário B: lista vazia (RLS), GET/DELETE do item de A → 404. Dashboard `/api/applications` saiu de 500 para 200.
- **Qualidade**: 105/105 testes Vitest, ESLint limpo nos arquivos alterados.
- **Pendente manual**: confirmação de e-mail no Supabase Auth (se desejado para dev), e signup público limitado por rate limit de e-mail do plano free.

### Sessão 2026-12-10 (auditoria funcional integrada — Etapas 1–8)
- **Bug crítico — modelo Groq inexistente**: `llama-3.3-70b-versatile` retorna 404 `model_not_found` na API atual. Default alterado para `openai/gpt-oss-120b` em `groq.ts` e `.env.local`. Processamento de currículo voltou a funcionar (perfil real extraído: nome, experiências, skills, idiomas).
- **Bug crítico — schemas Zod vs timestamps do Postgres**: `z.string().datetime()` rejeita formato `2026-12-10 08:51:57+00` retornado pelo PostgREST → `jobSchema.parse`/`agentConfigSchema.parse` quebravam discovery e config do agente. `.datetime()` removido dos schemas de job-discovery e agent (campos agora `z.string()`).
- **Bug — `match_score` ausente no schema de jobs**: coluna não existe em `jobs` (campo virtual de matching); adicionado `.default(null)` — discovery não quebra mais no parse.
- **Bug — `updated_at` inexistente em `jobs`/`job_sources`**: `upsertJob`/`upsertJobSource` escreviam coluna inexistente → updates falhavam. Colunas adicionadas via migration manual (Management API): `alter table ... add column if not exists updated_at timestamptz not null default now()`.
- **Navegação SaaS**: criado `src/components/app-nav.tsx` (nav lateral superior com links Candidaturas/Currículo/Preferências/Oportunidades/Histórico + estado ativo via usePathname), inserido nas 5 páginas autenticadas.
- **Testes E2E reais executados** (usuário real via admin API, sessão real): upload PDF via `/api/resumes` → 201; `processResume` com Groq real → `completed` com perfil estruturado; `discoverJobs` RSS/Atom real → 20 vagas; deduplicação confirmada (re-run não duplica); `computeMatch` → 20 matches (score máx 51); agent config create/toggle → OK; lock distribuído → exclusão mútua confirmada.
- **Qualidade**: 105/105 testes unitários, ESLint limpo, todas as rotas 200.
- **Pendente**: Inngest cloud sync (endpoints `/api/inngest` precisam URL pública ou `inngest-cli dev` local para crons/eventos); Brave Search key opcional; confirmação de e-mail Supabase Auth.
- **Bug — `GET /api/jobs/sources` 500**: `job_sources` não possui coluna `created_at` (fundação usa `discovered_at`); `.order("created_at")` quebrava a query. Corrigido para `.order("discovered_at")`. Varredura final de 14 endpoints autenticados: todas 200/201.

### Sessão 2026-12-10 (Etapa 9 — Deploy e operação autônoma cloud)
- **Deploy realizado**: `https://job-agent-ai.alfredogomes1995.workers.dev` via `vinext-cloudflare deploy` (Cloudflare Workers free, account alfredogomes1995@gmail.com). KV `VINEXT_KV_CACHE` existente reutilizado. 8 secrets configuradas via `wrangler secret put` (Supabase URL+keys, Groq, Inngest keys, JINA_API_KEY).
- **Inngest Cloud sincronizado**: app `job-agent-ai` (7 functions) via `POST /v2/apps/{id}/syncs` com signing key. Crons ativos: `autonomous-agent-loop` ( hourly + evento `agent/cycle.requested`), `job-discovery-scheduled` (hourly), `resume-recovery` (30min), `foundation-heartbeat` (daily).
- **Bug — steps Inngest aninhados**: `autonomousAgentLoop` chamava `step.run` por usuário DENTRO de outro `step.run` → runtime não resolve → worker cancelava ("hung"). Reestruturado: step de configs + um step por usuário no nível raiz. Ciclo completo verificado em produção: 60 vagas descobertas, 20 matches, execução registrada.
- **Bug — limite de subrequests do Workers free (~50/invocação)**: `upsertJob` fazia 2 requests por vaga → estourava. Novo `upsertJobs` em lote: 1 select + 1 insert + 1 update + 1 select. Agent cycle: checagem de candidaturas existentes agora é 1 query em lote (era 1 por match).
- **Bug — `discoverJobsScheduled` crashava sempre**: `jobDiscoveryConfigSchema.parse` exigia `BRAVE_SEARCH_API_KEY` (opcional na prática — provider tem fallback RSS). Parse removido.
- **Discovery robustecido**: 4 fontes gratuitas (WWR, Remotive, Himalayas RSS + RemoteOK JSON); fallback Jina Reader (`r.jina.ai` + `X-Return-Format: html`) quando fetch direto falha (WWR retorna 429 para IPs de datacenter). `JINA_API_KEY` em `.env.local` + Worker secret. `MAX_RESULTS_PER_SOURCE` 20→60.
- **Build**: `tsconfig.json` exclui `apps/` (extensão VSCode tem tsconfig próprio e quebrava `next build`/`tsc`). `npm run build` e `build:vinext` passam.
- **Testes E2E em produção**: evento `jobs/discover.requested` → 60 vagas persistidas; evento `agent/cycle.requested` → ciclo completo com execução `completed` em `agent_executions`; crons `resume-recovery` e `job-discovery-scheduled` COMPLETED automaticamente.
- **Pendências**: `searchJobs` sort_by `match_score` mapeado para data (coluna não existe); e-mail real depende de provider (NoOp); submissão automática real depende de adapters de plataforma (web_form é stub).

### Sessão 2026-12-10 (Etapa 10 — Automação real de candidaturas, LOCAL apenas)
- **Web Form Adapter real** (`form-engine.ts` + reescrita do adapter): fetch SSRF-safe (https only, bloqueia localhost/IPs privados/portas incomuns), fallback Jina, parser de formulários (inputs/selects/textareas), detecção de CAPTCHA/autenticação/SPA-sem-form, mapeamento campo→perfil real (nunca inventa e-mail/telefone/URL), submissão real via POST urlencoded quando o form permite, interpretação honesta da resposta (submitted só com evidência; 2xx sem confirmação → confirmation_pending; rejeição → failed; bloqueios → manual_action_required com evidência detalhada).
- **Provider Resend** (`email-provider/resend.ts`): envio real via API REST (free 100/dia), valida destinatário, registra message_id como evidência, filtra anexos vazios. Registrado automaticamente quando RESEND_API_KEY+RESEND_FROM_EMAIL configurados; NoOp permanece fallback. Bug corrigido: email-adapter enviava anexo PDF com conteúdo vazio — agora attachments: [].
- **Persistência de match_score**: migration `20261211000000-job-matches.sql` (NÃO aplicada — criar job_matches(user_id,job_id,resume_id,score,reasons,computed_at) + RLS + unique(user_id,job_id)). `persistMatchScores` upsert no ciclo do agente (não-fatal se tabela ausente). `searchJobs` com sort_by=match_score agora ordena pelo score real persistido (top 500 em memória, fallback para data se tabela não existir).
- **Orquestrador**: cap de 3 submissões/ciclo (orçamento de subrequests Workers free ~50), try/catch por candidatura (falha isolada não derruba ciclo), checagem de duplicatas em lote.
- **Segurança**: `sanitizeExternalText` em prompts Groq (prompt injection), guarda SSRF, sanitização de HTML antes do parse.
- **Interface**: STATUS_OPTIONS da página de candidaturas agora cobre todos os status do pipeline autônomo (Encontrada/Preparada/Enviando/Enviada/Aguardando confirmação/Requer ação/Falhou) + cores dedicadas.
- **Testes**: 147/147 (42 novos: form-engine, web-form-adapter E2E com fetch mockado, resend provider).
- **Pendente externo**: aplicar migration job_matches; criar conta Resend + verificar domínio/remetente; deploy requer autorização.

### Sessão 2026-12-10 (Etapa 11 — Integração, auditoria e preparação para produção, LOCAL apenas)
- **Escopo respeitado**: sem commit/push/deploy, sem aplicar migration em produção, sem e-mails/candidaturas reais, sem alteração de secrets. Estado inicial do Git: branch `main` = `origin/main`, 12 arquivos modificados das Etapas 9/10 não commitados + não rastreados (`resend.ts(.test)`, `form-engine.ts(.test)`, `web-form-adapter.test.ts`, migration job_matches, `nul` pré-existente) — nada foi sobrescrito/apagado.
- **11.2 Migration `job_matches` analisada e aprovada**: FKs (`user_id→auth.users` cascade, `job_id→jobs` cascade, `resume_id→resumes` set null), `CHECK score 0..100`, `UNIQUE(user_id,job_id)` (suporta o upsert `onConflict` do código), índices `(user_id)`, `(job_id)`, `(user_id, score desc)`, RLS com policy `auth.uid()=user_id` e trigger `set_updated_at`. Idempotente. Sem a tabela, o comportamento atual é degradação graciosa (matching em memória, `sort_by=match_score` cai para data, sem 500). **Procedimento seguro de aplicação (manual, com autorização)**: (1) backup/export do projeto Supabase; (2) executar `20261211000000-job-matches.sql` e depois `20261211000001-schema-drift-updated-at.sql` no SQL Editor ou `supabase db push` em staging; (3) validar `\d job_matches`, RLS e unique; (4) smoke: ciclo do agente grava scores e `GET /api/jobs/search?sort_by=match_score` ordena por score; (5) rollback = `drop table public.job_matches` (o código volta ao fallback sem erro).
- **Drift corrigido em migration nova** (`20261211000001-schema-drift-updated-at.sql`, NÃO aplicada): `jobs.updated_at`/`job_sources.updated_at` eram escritos pelo código, inexistentes na fundação e só existiam via ajuste manual de 2026-12-10 → banco novo a partir das migrations quebraria. Migration idempotente adiciona as colunas + triggers.
- **11.3 Multiusuário**: auditoria estática confirmou RLS `auth.uid()=user_id` em todas as tabelas do usuário (profiles, resumes*, applications, evidence, agent_*, processing_*, job_matches) e APIs usando somente `user.id` da sessão (nunca `user_id` do cliente); locks com índice único parcial por `(user_id, lock_type)`; limites diários filtrados por `user_id` (`evidence-tracker.ts`); "Preferências" = `agent_configs` (não há tabela preferences). Evidência real prévia: E2E de 2026-12-10 com usuário B (lista vazia, GET/DELETE do item de A → 404). **Não reexecutado contra o banco real nesta etapa**: `test-rls.mjs` usa service role, cria usuário e insere dados com IDs/credenciais fixos — executá-lo poderia mutar produção. Rerun seguro exige ambiente dev dedicado (pendente externo). Tabelas `jobs`/`job_sources` são leitura pública intencional; escritas só via service role.
- **Bugs comprovados corrigidos**:
  1. **E-mail ignorava `auto_email_enabled` e `max_emails_per_day` dentro do loop** (só gerava mensagem de erro e seguia). Agora o registry recebe `allowEmail` por iteração e cai para web_form/manual.
  2. **`web_form` inalcançável**: ordem era email→manual→web_form e o manual sempre se declara suportado; e-mail sem recrutador na descrição gerava `failed` terminal que bloqueava a vaga para sempre. Ordem corrigida (email→web_form→manual), `checkSupport`/`validateRequirements` do e-mail exigem destinatário extraível.
  3. **Registros presos em `prepared/submitting`**: falhas após a criação (update, exceção, transição inválida) não limpavam o registro. Agora são marcados `failed` (best-effort) — status exibido passa a ser verdadeiro; continua sem retry automático de `failed` (conservador contra duplicação/spam).
  4. **SSRF via redirect no fetch da página**: `redirect:"follow"` sem revalidar o destino. Agora manual, máx. 5 saltos, cada salto revalidado por `assertSafePublicUrl`. (DNS rebinding em host público que resolve para IP privado: sem controle de resolução no Workers fetch — risco residual documentado, mitigado por checks de host literal + redirects.)
  5. **Formulários GET não submetidos** (payload retornava null → manual): agora GET monta query string (substituindo a query da action, conforme spec HTML) e o adapter envia GET sem body.
  6. **Resend sem idempotência/retry**: adicionados `Idempotency-Key` (explícita do adapter por vaga/destinatário/candidato ou derivada do conteúdo), retry só em 429/5xx/rede (3 tentativas, backoff), `attempts`/`idempotency_key` na evidência junto ao `message_id`. Sem credenciais, nada é enviado (NoOp/`failed` limpo, testado).
  7. **Score semântico inválido + prompt injection**: `calculateSemanticScore` montava um prompt correto e descartava, chamando o extrator de currículo e pegando “o primeiro número” do JSON do perfil (manipulável pela descrição da vaga). Novo `scoreSemanticMatchWithGroq` com prompt dedicado, textos delimitados como dado não confiável e validação estrita de inteiro 0–100 (inválido → fallback determinístico). Extração de currículo também delimitada como dado.
  8. **`step.run` aninhado em `matchJobsToResume`** (padrão que trava no Workers, já documentado no agente): achatado para steps raiz.
  9. **UI**: paginação dupla fatiava no cliente após o servidor e esvaziava a página 2+; `STATUS_OPTIONS` tinha 16/18 status com rótulos divergentes dos canônicos; clique em “Ver anotações” não abria o modal; links externos aceitavam qualquer esquema (`javascript:` virou vetor de XSS) → `safeHttpUrl` http(s)-only em candidaturas/histórico/oportunidades; contadores da home ignoravam `failed`/`confirmation_pending`/`manual_action_required`; `notes` não duplica mais a evidência completa (fica em `application_evidence`).
  10. **`applications/schemas.ts`**: `.datetime()` removido dos campos vindos do banco (mesmo motivo da Etapa 9/10).
- **11.5/11.6 Cobertura**: E2E mockado do Web Form (HTML simples, obrigatórios/opcionais, textarea, select, checkbox/radio, GET, POST, redirect pós-submit→confirmation_pending, sinais ambíguos→confirmation_pending, CAPTCHA, login, SPA, URL inválida, falha de rede, redirect SSRF para metadata). Nenhuma submissão real externa (sem autorização). Resiliência: falhas por vaga isoladas, cap 3/ciclo mantido, lock distribuído, evidência antes do status; residuais documentados abaixo.
- **Qualidade**: **167/167 testes** (147 + 20 novos: GET/checkbox/radio, redirects SSRF, interpretação ambígua, idempotência/retry/não-retry 4xx do Resend, fallthrough do e-mail, seleção de adapter, score semântico estrito), `tsc --noEmit` limpo, **build Next exit 0 e build vinext exit 0**, ESLint 0 erros nos arquivos tocados (restam 13 erros pré-existentes em arquivos não tocados: `any` em scripts/testes legados e hooks no agent-config).
- **Riscos residuais**: rebinding DNS (Workers não permite pin de IP); retry do Inngest após falha parcial pode ver a própria execução `processing` e pular o ciclo (retoma no próximo cron); lock de 30 min sem renovação (ciclo >30 min pode sofrer takeover — unique `(user_id,job_id)` ainda protege duplicação); `POST /api/jobs/sources` sem gate de admin (hoje bloqueado pela RLS select-only, endpoint quebrado por acidente); busca de candidaturas com interpolação PostgREST não escapada (limitado aos próprios dados); `test-rls.mjs` legado com credenciais fixas — não executar em produção; arquivo `nul` não rastreado na raiz (lixo pré-existente, não removido); config Cloudflare divergente (`cloudflare.config.ts` sem `nodejs_compat`, presente no `vite.config.ts`).
- **Checklist de deploy (NÃO executado)**: [ ] autorizar deploy; [ ] aplicar migrations `20261211000000` + `20261211000001` (procedimento acima); [ ] secrets: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GROQ_API_KEY`, `GROQ_MODEL`, `INNGEST_EVENT_KEY`, `INNGEST_SIGNING_KEY`, `JINA_API_KEY` (opcional), `RESEND_API_KEY` + `RESEND_FROM_EMAIL` verificados (opcionais — sem eles e-mail degrada para web_form/manual); [ ] Inngest Cloud: resync das 7 funções após deploy; [ ] Cloudflare: confirmar KV/`nodejs_compat` no config efetivo de deploy; [ ] build Next+vinext verdes (repetir no commit final); [ ] pós-deploy: login, upload/processo de currículo, ciclo do agente com execução `completed`, conferir `job_matches` populada, testar 1 candidatura web_form com evidência (não marcar enviada sem confirmação); [ ] rollback: redeploy da versão anterior + `drop table job_matches` se necessário (código degrada sem a tabela).
- **Pendências externas**: aplicar as 2 migrations; conta/domínio Resend; rerun RLS multiusuário em ambiente dev isolado; autorização explícita para deploy.
