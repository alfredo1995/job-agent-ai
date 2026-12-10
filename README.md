# Job Agent AI

Plataforma SaaS em Node.js e TypeScript para descoberta autônoma de vagas, análise de currículos e recomendação de oportunidades. Inclui fluxo completo de candidaturas, agente autônomo e UI de configuração.

```
Fluxo esperado do agente
1. Configuração inicial
   
   Usuário cadastra currículo, cargos desejados, localização, salário e preferências.
2. Análise inteligente
   
   IA interpreta o currículo e constrói um perfil profissional estruturado.
3. Busca contínua
   
   Agente procura vagas em múltiplas fontes, sem depender do navegador aberto.
4. Avaliação automática
   
   Analisa compatibilidade, requisitos, salário, localização e senioridade.
5. Candidatura automática
   
   Preenche formulários e envia candidaturas quando permitido, usando informações verdadeiras do currículo.
6. Acompanhamento
   
   Registra envios comprovados, acompanha respostas e atualiza os status.

```

## Configuração

1. Copie `.env.example` para `.env.local`.
2. Selecione ou crie um projeto Supabase e configure a URL e a chave publishable.
3. Execute as migrations em ordem no SQL Editor:
   - `supabase/migrations/20261206000000_foundation.sql`
   - `supabase/migrations/20261206010000_resume_intelligence.sql`
4. Configure as chaves do Inngest para processamento em segundo plano.
5. Instale as dependências com `npm install`.
6. Consulte [`INTEGRATION_SETUP.md`](./INTEGRATION_SETUP.md) para detalhes de Auth, Storage, RLS e integrações.

As credenciais externas não são incluídas no projeto.

## Comandos

```powershell

cd $env:USERPROFILE\Documents
git clone https://github.com/alfredo1995/job-agent-ai.git
cd job-agent-ai
npm.cmd install
npm.cmd run dev

npm run dev
npm run test
npm run lint
npm run build
npm run dev:vinext
npm run build:vinext
npm run deploy:vinext
```

# Job Agent AI

Plataforma SaaS em Node.js e TypeScript para descoberta autônoma de vagas, análise de currículos e recomendação de oportunidades. Inclui fluxo completo de candidaturas (Etapa 8), agente autônomo com locks distribuídos e evidências (Etapas C, D, E) e UI de configuração do agente.

## Endpoints locais

- `/` - interface inicial
- `/login` - tela de login e cadastro de usuários (Supabase Auth)
- `/agent-config` - configuração do agente autônomo (cargos, áreas, localidades, score mínimo, limites, auto-apply, auto-email)
- `/applications` - minhas candidaturas (tabela, filtros, status, observações)
- `/opportunities` - dashboard de oportunidades com matching
- `/api/health` - estado das integrações
- `/api/inngest` - inscrição e execução das funções Inngest
- `/api/applications` - listar e criar candidaturas
- `/api/applications/[id]` - detalhar, editar e excluir candidatura
- `/api/agent-config` - configuração do agente (GET/POST)
- `/api/agent-config/[id]` - atualizar configuração do agente (PATCH)
- `/api/agent-control` - ativar/pausar o agente (POST)
- `/api/agent-executions` - listar execuções do agente (GET)

## Segurança

- Não exponha `SUPABASE_SERVICE_ROLE_KEY`, chaves de LLM ou chaves de provedores no frontend.
- Todas as tabelas pessoais usam RLS.
- O bucket `resumes` é privado.
- A automação de candidaturas está implementada via agente autônomo (Etapas C, D, E) com locks distribuídos, state machine e evidências de submissão; exige as migrations SQL aplicadas e credenciais Inngest/Supabase configuradas.

## Custos e limites

- Supabase Free: 500 MB de banco, 1 GB de Storage, projeto pausado após inatividade conforme os termos atuais.
- Cloudflare Workers: plano gratuito sujeito aos limites publicados pela Cloudflare.
- Inngest: plano gratuito sujeito aos limites publicados pela Inngest.
- Groq, Brave Search e OpenAI: utilizar apenas quando houver credenciais próprias e cota disponível.
- Não são realizadas chamadas pagas automaticamente.

## Etapa 2 — currículos

- Upload privado de PDF/DOCX até 10 MB.
- Extração com `unpdf` e `mammoth`, sem Python.
- Interpretação estruturada pela Groq com schema Zod.
- Estados reais de processamento, reprocessamento e edição manual.
- Signed URLs temporárias para acessar os documentos originais.
- O link de download usa uma URL assinada válida por 60 segundos.
- O Inngest executa `resume-process-requested` e recupera tarefas interrompidas a cada 30 minutos.

### Endpoints de currículos

- `GET /api/resumes` lista os currículos do usuário autenticado.
- `POST /api/resumes` recebe um PDF ou DOCX no campo `file` de um formulário multipart.
- `GET /api/resumes/[id]` consulta um currículo próprio.
- `PATCH /api/resumes/[id]` valida e salva as edições do perfil estruturado.
- `DELETE /api/resumes/[id]` exclui o currículo e seu arquivo privado.
- `POST /api/resumes/[id]/process` agenda o processamento pelo Inngest.
- `GET /api/resumes/[id]/download` redireciona para uma URL assinada temporária.

Todos os endpoints de currículo exigem autenticação e restringem as operações ao usuário proprietário. O binding Cloudflare KV `VINEXT_KV_CACHE` é declarado em `cloudflare.config.ts`.

Sem `GROQ_API_KEY`, a extração continua disponível, mas a interpretação fica pendente e é registrada na interface. A Etapa 2 não usa OpenAI como fallback.

### Testes da Etapa 2

Execute `npm run test`, `npm run lint` e `npm run build:vinext`. Os testes automatizados locais cobrem extração, validação do perfil e regras das migrations; a validação ponta a ponta contra serviços reais exige credenciais configuradas e um endpoint implantado.

## Documentação

Atualize este README no mesmo conjunto de mudanças sempre que um push alterar funcionalidades, configuração ou comandos.

## Etapa 3 — Extensão VS Code (AI Coding Agent)

A extensão `ai-coding-agent` está em `apps/vscode/` e oferece assistência de código com BYOK (Bring Your Own Key).

### Provedores suportados

- OpenRouter (padrão: `openai/gpt-oss-120b`)
- OpenAI
- Google Gemini
- Anthropic
- Ollama (local, sem chave de API)
- LM Studio (local, sem chave de API)
- OpenAI Compatible

### Comandos da paleta

- `AI Coding Agent: Abrir Configurações` — painel webview para definir provedor, modelo, chave de API, temperatura e tokens máximos.
- `AI Coding Agent: Conversar com a IA` — chat livre com o modelo configurado.
- `AI Coding Agent: Explicar Código Selecionado` — explica o código selecionado no editor ativo.
- `AI Coding Agent: Refatorar Código Selecionado` — sugere refatoração para o código selecionado.
- `AI Coding Agent: Gerar Testes para Código Selecionado` — gera testes unitários para o código selecionado.

### Armazenamento

As chaves de API são armazenadas no cofre de credenciais do VS Code (`context.secrets`), nunca em texto puro. Configurações de provedor e modelo ficam no `workspace configuration` (`ai-coding-agent.*`).

### Gerar o .vsix

```powershell
# Na raiz do repositório:
npm run vscode:package

# Ou diretamente no diretório da extensão:
cd apps/vscode
npx tsc -p ./tsconfig.json
npx @vscode/vsce package
```

O artefato `ai-coding-agent-1.0.0.vsix` será gerado em `apps/vscode/`.

### Instalar no VS Code

```powershell
code --install-extension apps/vscode/ai-coding-agent-1.0.0.vsix
```

Ou use a interface do VS Code: `Extensions` → `...` → `Install from VSIX` → selecione o arquivo `.vsix`.

### Desenvolvimento

```powershell
cd apps/vscode
npm run typecheck   # tsc --noEmit
npm run compile     # tsc -p ./tsconfig.json
npm run package     # compile + vsce package
```
