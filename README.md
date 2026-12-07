# Job Agent AI

Plataforma SaaS em Node.js e TypeScript para descoberta autônoma de vagas, análise de currículos e recomendação de oportunidades. Esta etapa entrega a fundação do MVP.

## Etapa 1

- Next.js 16 com App Router e Tailwind CSS
- vinext para Cloudflare Workers
- Supabase Auth, PostgreSQL, Storage e RLS
- Inngest para funções duráveis e agendamento
- Zod para validação
- Vitest para testes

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
npm run dev
npm run test
npm run lint
npm run build
npm run dev:vinext
npm run build:vinext
npm run deploy:vinext
```

## Endpoints locais

- `/` - interface inicial
- `/api/health` - estado das integrações
- `/api/inngest` - inscrição e execução das funções Inngest

## Segurança

- Não exponha `SUPABASE_SERVICE_ROLE_KEY`, chaves de LLM ou chaves de provedores no frontend.
- Todas as tabelas pessoais usam RLS.
- O bucket `resumes` é privado.
- A automação de candidaturas não está implementada nesta versão.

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
