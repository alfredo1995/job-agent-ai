import type { Job } from "@/modules/job-discovery/schemas";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";

// ============================================================================
// Form Engine — análise e submissão honesta de formulários de candidatura
// compatível com Cloudflare Workers (sem navegador).
//
// Princípios:
// - Nunca contornar CAPTCHA, autenticação ou mecanismos anti-bot.
// - Nunca inventar dados pessoais: só preenche campos para os quais o
//   perfil do currículo possui informação real.
// - Só declara "submitted" quando o servidor confirma a recepção.
// ============================================================================

const REQUEST_TIMEOUT_MS = 15_000;
const JINA_TIMEOUT_MS = 30_000;
const MAX_HTML_BYTES = 2_000_000;

export interface FormField {
  name: string;
  type: string;
  required: boolean;
  label: string | null;
  value: string | null;
  options?: string[];
}

export interface HtmlForm {
  action: string | null;
  method: "GET" | "POST";
  enctype: string;
  fields: FormField[];
  hasFileInput: boolean;
  id: string | null;
  className: string | null;
}

export interface FormAnalysis {
  url: string;
  fetched: boolean;
  fetch_error: string | null;
  forms: HtmlForm[];
  blockers: string[];
  looks_like_js_app: boolean;
}

export interface FieldMapping {
  field: FormField;
  value: string | null;
  source: "profile" | "derived" | "missing";
}

export interface SubmissionPayload {
  url: string;
  method: "GET" | "POST";
  contentType: string;
  body: string;
}

// ---------------------------------------------------------------------------
// SSRF guard
// ---------------------------------------------------------------------------

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "metadata.google.internal",
]);

const PRIVATE_IP_PATTERN = /^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.|fc|fd|fe80)/i;

export function assertSafePublicUrl(rawUrl: string): URL {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error(`URL inválida: ${rawUrl}`);
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error(`Protocolo não permitido: ${url.protocol}`);
  }

  const hostname = url.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(hostname) || PRIVATE_IP_PATTERN.test(hostname)) {
    throw new Error(`Destino bloqueado por política de segurança: ${hostname}`);
  }

  // Portas não padrão incomuns são suspeitas em contexto de candidatura
  if (url.port && !["80", "443", "8080", "8443"].includes(url.port)) {
    throw new Error(`Porta não permitida: ${url.port}`);
  }

  return url;
}

// ---------------------------------------------------------------------------
// Fetch com fallback Jina (mesmo padrão do discovery provider)
// ---------------------------------------------------------------------------

const MAX_REDIRECT_HOPS = 5;

async function fetchHtmlDirect(url: string): Promise<string> {
  // Redirects seguidos manualmente: cada salto é revalidado por
  // assertSafePublicUrl. Com redirect:"follow" o destino final nunca era
  // revalidado — um servidor público poderia redirecionar para IP privado
  // ou endpoint de metadados (SSRF via redirect).
  let currentUrl = assertSafePublicUrl(url).toString();

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    const response = await fetch(currentUrl, {
      method: "GET",
      headers: {
        Accept: "text/html,application/xhtml+xml,*/*",
        "User-Agent": "JobAgentAI/1.0 (application assistant; contact: admin@jobagent.ai)",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });

    const status = response.status ?? (response.ok ? 200 : 0);

    if (status >= 300 && status < 400) {
      const location = response.headers?.get?.("location");
      if (!location) {
        throw new Error(`HTTP ${status} sem Location`);
      }
      if (hop === MAX_REDIRECT_HOPS) {
        throw new Error("Too many redirects");
      }
      currentUrl = assertSafePublicUrl(new URL(location, currentUrl).toString()).toString();
      continue;
    }

    if (!response.ok) {
      throw new Error(`HTTP ${status}`);
    }

    const text = await response.text();
    if (text.length > MAX_HTML_BYTES) {
      return text.slice(0, MAX_HTML_BYTES);
    }
    return text;
  }

  throw new Error("Too many redirects");
}

async function fetchHtmlViaJina(url: string, apiKey: string): Promise<string> {
  const response = await fetch(`https://r.jina.ai/${url}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "X-Return-Format": "html",
      Accept: "text/html",
    },
    signal: AbortSignal.timeout(JINA_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`Jina fallback HTTP ${response.status}`);
  }

  return response.text();
}

export async function fetchPageHtml(url: string): Promise<{ html: string; via: "direct" | "jina" }> {
  assertSafePublicUrl(url);
  try {
    return { html: await fetchHtmlDirect(url), via: "direct" };
  } catch (directError) {
    const jinaKey = process.env.JINA_API_KEY;
    if (!jinaKey) throw directError;
    return { html: await fetchHtmlViaJina(url, jinaKey), via: "jina" };
  }
}

// ---------------------------------------------------------------------------
// Parsing de formulários (regex-based, sem dependência de DOM)
// ---------------------------------------------------------------------------

function decodeEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .trim();
}

function stripNoise(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
}

function parseInputTag(tag: string): FormField | null {
  const nameMatch = tag.match(/\bname\s*=\s*["']([^"']+)["']/i);
  if (!nameMatch) return null;
  const typeMatch = tag.match(/\btype\s*=\s*["']([^"']+)["']/i);
  const type = (typeMatch?.[1] ?? "text").toLowerCase();
  if (["hidden", "submit", "button", "image", "reset"].includes(type)) return null;
  const required = /\brequired\b/i.test(tag) || /\baria-required\s*=\s*["']true["']/i.test(tag);
  const valueMatch = tag.match(/\bvalue\s*=\s*["']([^"']*)["']/i);
  const idMatch = tag.match(/\bid\s*=\s*["']([^"']+)["']/i);
  return {
    name: decodeEntities(nameMatch[1]),
    type,
    required,
    label: idMatch ? decodeEntities(idMatch[1]) : null,
    value: valueMatch ? decodeEntities(valueMatch[1]) : null,
  };
}

function parseSelectTag(tag: string, innerHtml: string): FormField | null {
  const nameMatch = tag.match(/\bname\s*=\s*["']([^"']+)["']/i);
  if (!nameMatch) return null;
  const required = /\brequired\b/i.test(tag);
  const options: string[] = [];
  const optionRegex = /<option[^>]*value\s*=\s*["']([^"']*)["'][^>]*>([\s\S]*?)<\/option>/gi;
  let m: RegExpExecArray | null;
  while ((m = optionRegex.exec(innerHtml)) !== null) {
    options.push(decodeEntities(m[2].replace(/<[^>]*>/g, "")));
    if (options.length >= 50) break;
  }
  return {
    name: decodeEntities(nameMatch[1]),
    type: "select",
    required,
    label: null,
    value: null,
    options,
  };
}

function parseTextareaTag(tag: string, innerHtml: string): FormField | null {
  const nameMatch = tag.match(/\bname\s*=\s*["']([^"']+)["']/i);
  if (!nameMatch) return null;
  const required = /\brequired\b/i.test(tag);
  return {
    name: decodeEntities(nameMatch[1]),
    type: "textarea",
    required,
    label: null,
    value: decodeEntities(innerHtml.replace(/<[^>]*>/g, "")),
  };
}

export function parseHtmlForms(html: string): { forms: HtmlForm[]; hasJsApp: boolean } {
  const clean = stripNoise(html);

  // Heurística de SPA: raiz vazia + bundle JS, sem forms no HTML
  const hasForms = /<form[\s>]/i.test(clean);
  const hasReactRoot = /<div[^>]*id\s*=\s*["'](root|app|__next)["']/i.test(clean);
  // Contar scripts no HTML original — stripNoise já removeu os pares
  // <script>...</script> de `clean`.
  const scriptCount = (html.match(/<script/gi) ?? []).length;
  const hasJsApp = !hasForms && hasReactRoot && scriptCount > 3;

  const forms: HtmlForm[] = [];
  const formRegex = /<form\b([^>]*)>([\s\S]*?)<\/form>/gi;
  let formMatch: RegExpExecArray | null;

  while ((formMatch = formRegex.exec(clean)) !== null && forms.length < 10) {
    const attrs = formMatch[1];
    const inner = formMatch[2];

    const actionMatch = attrs.match(/\baction\s*=\s*["']([^"']*)["']/i);
    const methodMatch = attrs.match(/\bmethod\s*=\s*["']([^"']+)["']/i);
    const enctypeMatch = attrs.match(/\benctype\s*=\s*["']([^"']+)["']/i);
    const idMatch = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
    const classMatch = attrs.match(/\bclass\s*=\s*["']([^"']+)["']/i);

    const fields: FormField[] = [];
    let hasFileInput = false;

    // inputs
    const inputRegex = /<input\b[^>]*>/gi;
    let inputMatch: RegExpExecArray | null;
    while ((inputMatch = inputRegex.exec(inner)) !== null) {
      const field = parseInputTag(inputMatch[0]);
      if (!field) continue;
      if (field.type === "file") {
        hasFileInput = true;
        continue; // file inputs não entram no payload urlencoded
      }
      fields.push(field);
    }

    // selects
    const selectRegex = /<select\b[^>]*>[\s\S]*?<\/select>/gi;
    let selectMatch: RegExpExecArray | null;
    while ((selectMatch = selectRegex.exec(inner)) !== null) {
      const field = parseSelectTag(selectMatch[0], selectMatch[0]);
      if (field) fields.push(field);
    }

    // textareas
    const textareaRegex = /<textarea\b[^>]*>[\s\S]*?<\/textarea>/gi;
    let taMatch: RegExpExecArray | null;
    while ((taMatch = textareaRegex.exec(inner)) !== null) {
      const field = parseTextareaTag(taMatch[0], taMatch[0]);
      if (field) fields.push(field);
    }

    if (fields.length === 0 && !hasFileInput) continue;

    forms.push({
      action: actionMatch ? decodeEntities(actionMatch[1]) : null,
      method: (methodMatch?.[1]?.toUpperCase() === "GET" ? "GET" : "POST") as "GET" | "POST",
      enctype: (enctypeMatch?.[1] ?? "application/x-www-form-urlencoded").toLowerCase(),
      fields,
      hasFileInput,
      id: idMatch ? decodeEntities(idMatch[1]) : null,
      className: classMatch ? decodeEntities(classMatch[1]) : null,
    });
  }

  return { forms, hasJsApp };
}

// ---------------------------------------------------------------------------
// Detecção de bloqueios (CAPTCHA, autenticação) — nunca contornar
// ---------------------------------------------------------------------------

const CAPTCHA_PATTERNS = [
  /recaptcha/i,
  /hcaptcha/i,
  /turnstile/i,
  /captcha/i,
  /cf-challenge/i,
  /datadome/i,
  /perimeterx/i,
  /arkoselabs/i,
];

const AUTH_PATTERNS = [
  /type\s*=\s*["']password["']/i,
  /sign[-_ ]?in/i,
  /log[-_ ]?in/i,
  /authenticate/i,
];

export function detectBlockers(html: string, forms: HtmlForm[]): string[] {
  const blockers: string[] = [];
  const clean = stripNoise(html);

  for (const pattern of CAPTCHA_PATTERNS) {
    if (pattern.test(clean)) {
      blockers.push("captcha_detected");
      break;
    }
  }

  const hasPasswordField = forms.some((f) => f.fields.some((field) => field.type === "password"));
  const authSignals = AUTH_PATTERNS.filter((p) => p.test(clean)).length;
  if (hasPasswordField || authSignals >= 2) {
    blockers.push("authentication_required");
  }

  return blockers;
}

// ---------------------------------------------------------------------------
// Mapeamento de campos → dados reais do perfil
// ---------------------------------------------------------------------------

function normalizeFieldName(name: string): string {
  return name.toLowerCase().replace(/[\[\]\s_.\-]/g, "");
}

function buildProfileDerived(profile: ResumeProfile, job: Job): {
  name: string | null;
  summary: string | null;
  skillsList: string;
  experienceText: string;
  educationText: string;
  languagesText: string;
} {
  const name = profile.name ?? null;
  const summary = profile.professional_summary ?? null;

  const skills = [
    ...profile.technical_skills,
    ...profile.behavioral_skills,
    ...profile.specific_knowledge,
  ].map((s) => s.name).filter(Boolean);
  const skillsList = Array.from(new Set(skills)).slice(0, 20).join(", ");

  const experienceText = profile.experiences
    .slice(0, 3)
    .map((exp) => {
      const parts = [exp.title, exp.company].filter(Boolean).join(" na ");
      return exp.description ? `${parts}: ${exp.description}` : parts;
    })
    .filter(Boolean)
    .join(" | ");

  const educationText = profile.education
    .slice(0, 2)
    .map((edu) => [edu.degree, edu.field, edu.institution].filter(Boolean).join(" - "))
    .filter(Boolean)
    .join(" | ");

  const languagesText = profile.languages
    .map((l) => `${l.language}${l.proficiency ? ` (${l.proficiency})` : ""}`)
    .join(", ");

  void job;
  return { name, summary, skillsList, experienceText, educationText, languagesText };
}

// Heurística de mapeamento: nome do campo → valor derivado do perfil.
// Campos que o perfil NÃO possui (email, telefone, LinkedIn, arquivo de
// currículo) retornam null → missing → ação manual.
export function mapFieldsToProfile(
  form: HtmlForm,
  profile: ResumeProfile,
  job: Job,
): FieldMapping[] {
  const derived = buildProfileDerived(profile, job);
  const mappings: FieldMapping[] = [];

  const coverLetterText = [
    derived.summary,
    derived.experienceText ? `Experiência: ${derived.experienceText}` : null,
    derived.skillsList ? `Habilidades: ${derived.skillsList}` : null,
  ].filter(Boolean).join("\n\n");

  for (const field of form.fields) {
    const key = normalizeFieldName(field.name);
    const label = (field.label ?? "").toLowerCase();
    const haystack = `${key} ${label}`;

    let value: string | null = null;
    let source: FieldMapping["source"] = "missing";

    if (/^(name|fullname|yourname|candidate.?name|first.?name|nome|nomecompleto)/.test(haystack)) {
      if (/first|primeiro/.test(haystack) && derived.name?.includes(" ")) {
        value = derived.name.split(" ")[0];
      } else if (/last|sur|sobrenome/.test(haystack) && derived.name?.includes(" ")) {
        value = derived.name.split(" ").slice(1).join(" ");
      } else {
        value = derived.name;
      }
      if (value) source = "profile";
    } else if (/summary|resumo|objective|cover|coverletter|mensagem|message|why|motivation|porque|porquê/.test(haystack)) {
      value = coverLetterText || derived.summary;
      if (value) source = "derived";
    } else if (/skill|habilidade|tecnologia|tech|competenc/.test(haystack)) {
      value = derived.skillsList || null;
      if (value) source = "derived";
    } else if (/experience|experiencia|hist[óo]rico/.test(haystack)) {
      value = derived.experienceText || null;
      if (value) source = "derived";
    } else if (/education|formacao|forma[cç][ãa]o|degree|graduacao/.test(haystack)) {
      value = derived.educationText || null;
      if (value) source = "derived";
    } else if (/language|idioma|portugues|english/.test(haystack)) {
      value = derived.languagesText || null;
      if (value) source = "derived";
    } else if (/location|cidade|city|country|pais|endere[cç]o|address/.test(haystack)) {
      // Perfil não possui localização — nunca inventar
      value = null;
    } else if (/email|e-?mail|correo/.test(haystack)) {
      value = null; // perfil não possui e-mail — nunca inventar
    } else if (/phone|telefone|celular|mobile|whatsapp/.test(haystack)) {
      value = null; // perfil não possui telefone
    } else if (/linkedin|github|portfolio|website|site/.test(haystack)) {
      value = null; // perfil não possui URLs
    } else if (/resume|curriculo|cv|upload|anexo|attach|file/.test(haystack)) {
      value = null; // upload de arquivo não suportado sem o binário
    } else if (field.type === "select" && field.options && field.options.length > 0) {
      // Tentar casar opção com skills/idiomas do perfil
      const lowerOptions = field.options.map((o) => o.toLowerCase());
      const skillMatch = derived.skillsList
        .split(",")
        .map((s) => s.trim().toLowerCase())
        .find((s) => s && lowerOptions.some((o) => o.includes(s) || s.includes(o)));
      if (skillMatch) {
        const idx = lowerOptions.findIndex((o) => o.includes(skillMatch) || skillMatch.includes(o));
        value = field.options[idx] ?? null;
        if (value) source = "derived";
      }
    }

    // Campo não obrigatório sem mapeamento: preencher com string vazia é
    // aceitável apenas se o campo aceitar vazio; caso contrário marca missing.
    if (!value && field.type !== "checkbox" && field.type !== "radio") {
      source = "missing";
    }

    mappings.push({ field, value, source });
  }

  return mappings;
}

export function missingRequiredFields(mappings: FieldMapping[]): FormField[] {
  return mappings
    .filter((m) => m.field.required && (m.source === "missing" || !m.value))
    .map((m) => m.field);
}

// ---------------------------------------------------------------------------
// Construção do payload de submissão (application/x-www-form-urlencoded)
// ---------------------------------------------------------------------------

export function buildUrlEncodedPayload(
  pageUrl: string,
  form: HtmlForm,
  mappings: FieldMapping[],
): SubmissionPayload | null {
  // GET e POST urlencoded são suportados. multipart/upload de arquivo
  // continua não suportado (sem binário do currículo) → null → manual.
  if (form.method === "POST" && form.enctype && form.enctype !== "application/x-www-form-urlencoded") return null;
  if (form.hasFileInput) return null;

  const action = form.action
    ? new URL(form.action, pageUrl).toString()
    : pageUrl;

  assertSafePublicUrl(action);

  const params = new URLSearchParams();
  const mappedByName = new Map(mappings.map((m) => [m.field.name, m]));

  for (const field of form.fields) {
    const mapping = mappedByName.get(field.name);
    if (!mapping) continue;

    if (field.type === "checkbox" || field.type === "radio") {
      if (mapping.value) params.append(field.name, mapping.value);
      continue;
    }

    if (field.type === "select") {
      const value = mapping.value ?? field.value;
      if (value) params.append(field.name, value);
      continue;
    }

    // text/textarea/etc: usar valor mapeado; se missing e não obrigatório,
    // omitir (não enviar lixo); se obrigatório e missing, o chamador já
    // deve ter abortado antes.
    if (mapping.value) {
      params.append(field.name, mapping.value);
    } else if (!field.required && field.value) {
      params.append(field.name, field.value);
    }
  }

  if ([...params.keys()].length === 0) return null;

  if (form.method === "GET") {
    // Conforme a especificação HTML, em formulários GET a query string da
    // action é substituída pelos dados do formulário.
    const target = new URL(action);
    target.search = params.toString();
    return {
      url: target.toString(),
      method: "GET",
      contentType: "",
      body: "",
    };
  }

  return {
    url: action,
    method: "POST",
    contentType: "application/x-www-form-urlencoded",
    body: params.toString(),
  };
}

// ---------------------------------------------------------------------------
// Interpretação da resposta do servidor
// ---------------------------------------------------------------------------

const SUCCESS_PATTERNS = [
  /thank you/i,
  /obrigad/i,
  /application (has been )?(received|submitted)/i,
  /candidatura (foi )?(recebida|enviada)/i,
  /successfully (applied|submitted)/i,
  /we('ll| will) (be in )?touch/i,
  /confirmation/i,
];

const FAILURE_PATTERNS = [
  /error/i,
  /invalid/i,
  /required field/i,
  /please (fill|correct|check)/i,
  /falha/i,
];

export function interpretSubmissionResponse(
  status: number,
  bodyText: string,
): { result: "submitted" | "confirmation_pending" | "failed"; evidence: Record<string, unknown> } {
  const sample = bodyText.slice(0, 200_000);

  if (status >= 200 && status < 300) {
    const hasSuccess = SUCCESS_PATTERNS.some((p) => p.test(sample));
    const hasFailure = FAILURE_PATTERNS.some((p) => p.test(sample));

    if (hasSuccess && !hasFailure) {
      return {
        result: "submitted",
        evidence: { http_status: status, confirmation_signal: "success_message" },
      };
    }
    // 2xx sem mensagem clara: servidor aceitou mas não confirmou → pending
    return {
      result: "confirmation_pending",
      evidence: { http_status: status, confirmation_signal: "http_2xx_no_message" },
    };
  }

  if (status >= 300 && status < 400) {
    // Redirect pós-submit é comum; sem seguir não dá para confirmar
    return {
      result: "confirmation_pending",
      evidence: { http_status: status, confirmation_signal: "redirect_after_submit" },
    };
  }

  return {
    result: "failed",
    evidence: { http_status: status, body_sample: sample.slice(0, 500) },
  };
}

// ---------------------------------------------------------------------------
// Análise completa de uma página de vaga
// ---------------------------------------------------------------------------

export async function analyzeJobPage(url: string): Promise<FormAnalysis> {
  try {
    const { html } = await fetchPageHtml(url);
    const { forms, hasJsApp } = parseHtmlForms(html);
    const blockers = detectBlockers(html, forms);
    return {
      url,
      fetched: true,
      fetch_error: null,
      forms,
      blockers,
      looks_like_js_app: hasJsApp,
    };
  } catch (error) {
    return {
      url,
      fetched: false,
      fetch_error: error instanceof Error ? error.message : String(error),
      forms: [],
      blockers: [],
      looks_like_js_app: false,
    };
  }
}

// Selecionar o formulário mais provável de candidatura:
// prefere forms com campos de nome/email ou textarea longo; evita forms de
// busca/login (poucos campos, action de search).
export function selectApplicationForm(forms: HtmlForm[]): HtmlForm | null {
  if (forms.length === 0) return null;

  const scored = forms.map((form) => {
    let score = 0;
    const names = form.fields.map((f) => normalizeFieldName(f.name)).join(" ");
    if (/name|nome/.test(names)) score += 3;
    if (/email|mail/.test(names)) score += 2;
    if (/message|cover|summary|resumo|textarea/.test(names)) score += 2;
    if (form.fields.some((f) => f.type === "textarea")) score += 2;
    if (form.hasFileInput) score += 1;
    if (form.method === "POST") score += 1;
    if (/search|busca|newsletter|subscribe/.test(form.action ?? "")) score -= 5;
    if (form.fields.length <= 2) score -= 2;
    return { form, score };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored[0].score > 0 ? scored[0].form : null;
}
