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
2. Crie um projeto Supabase e configure URL e chave publishable.
3. Execute a migration `supabase/migrations/20261206000000_foundation.sql` no SQL Editor.
4. Configure um projeto Inngest e forneça a chave de assinatura.
5. Instale as dependências com `npm install`.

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
- Migration adicional: `supabase/migrations/20261206010000_resume_intelligence.sql`.

Sem `GROQ_API_KEY`, a extração continua disponível, mas a interpretação fica pendente e fica registrada na interface.
