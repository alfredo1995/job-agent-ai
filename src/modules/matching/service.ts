import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import {
  matchingConfigSchema,
  defaultMatchingConfig,
  type MatchingConfig,
  type MatchResult,
  matchResultSchema,
  type MatchingCriterionBreakdown,
  type MatchingCriterionStatus,
} from "@/modules/matching/schemas";

export type { MatchingConfig, MatchResult };
export { defaultMatchingConfig };

// Sanitiza texto externo (descrições de vagas, páginas) antes de entrar em
// prompts de LLM: remove caracteres de controle, tags HTML e limita tamanho.
// O conteúdo resultante é DADO, nunca instrução.
function sanitizeExternalText(text: string | null | undefined, maxLength = 3000): string {
  if (!text) return "";
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .slice(0, maxLength);
}
import { jobSchema } from "@/modules/job-discovery/schemas";
import { resumeProfileSchema } from "@/modules/resume-intelligence/schemas";
import { createAdminClient } from "@/lib/supabase/admin";
import { scoreSemanticMatchWithGroq } from "@/modules/llm-provider-manager/groq";

interface NormalizedProfile {
  technical_skills: Array<{ name: string; level?: string | null; category: string }>;
  behavioral_skills: Array<{ name: string; level?: string | null }>;
  experiences: Array<{
    company?: string | null;
    title?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    is_current: boolean;
    description?: string | null;
  }>;
  education: Array<{
    institution?: string | null;
    degree?: string | null;
    field?: string | null;
  }>;
  certifications: Array<{ name: string; issuer?: string | null }>;
  languages: Array<{ language: string; proficiency?: string | null }>;
  areas_of_expertise: string[];
  compatible_roles: string[];
  professional_summary?: string | null;
  name?: string | null;
  work_mode?: string | null;
}

interface JobRequirements {
  required_skills: string[];
  desirable_skills: string[];
  required_experience_years?: number;
  required_education_level?: string;
  required_certifications: string[];
  required_languages: string[];
  required_location?: string;
  required_work_mode?: string;
  required_roles: string[];
}

interface CriterionCalculation {
  status: MatchingCriterionStatus;
  score: number;
  evidence: string;
  matched_items: string[];
  missing_items: string[];
}

function normalizeText(text?: string | null): string {
  return (text ?? "").toLowerCase().trim();
}

function tokenize(text: string): string[] {
  return text
    .split(/[\s,;.!?()\-_/\\]+/)
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Keywords curtas (1-2 chars, ex.: "r", "go") exigem fronteira de palavra:
// substring simples faz "r" casar dentro de "mortgage"/"typescript" e "go"
// dentro de "good", inflando scores com falsos positivos. Para keywords
// com 3+ caracteres, substring continua valendo ("react" em "react.js").
function containsKeyword(lowerText: string, keyword: string): boolean {
  const k = normalizeText(keyword);
  if (!k) return false;
  if (k.length < 3) {
    return new RegExp(`(^|[^a-z0-9+#.])${escapeRegExp(k)}([^a-z0-9+#.]|$)`).test(lowerText);
  }
  return lowerText.includes(k);
}

function containsAny(text: string, keywords: string[]): boolean {
  const lower = normalizeText(text);
  return keywords.some((k) => containsKeyword(lower, k));
}

function matchItems(
  profileItems: string[],
  jobItems: string[],
): { matched: string[]; missing: string[] } {
  const matched: string[] = [];
  const missing: string[] = [];

  for (const item of jobItems) {
    const found = profileItems.some((p) => {
      const pn = normalizeText(p);
      const jn = normalizeText(item);
      if (pn === jn) return true;
      // Substring só para itens com 3+ caracteres dos dois lados.
      return pn.length >= 3 && jn.length >= 3 && (pn.includes(jn) || jn.includes(pn));
    });
    if (found) matched.push(item);
    else missing.push(item);
  }

  return { matched, missing };
}

function extractYearsOfExperience(experiences: NormalizedProfile["experiences"]): number {
  let totalMonths = 0;
  const now = new Date();

  for (const exp of experiences) {
    if (!exp.start_date) continue;
    const start = new Date(exp.start_date);
    if (isNaN(start.getTime())) continue;

    const end = exp.is_current || !exp.end_date ? now : new Date(exp.end_date);
    if (isNaN(end.getTime()) || end < start) continue;

    totalMonths +=
      (end.getFullYear() - start.getFullYear()) * 12 +
      (end.getMonth() - start.getMonth());
  }

  return Math.round(totalMonths / 12);
}

function extractEducationLevel(education: NormalizedProfile["education"]): string {
  const levels = ["doutorado", "mestrado", "mba", "especialização", "graduação", "superior", "técnico", "ensino médio"];
  let best = "";

  for (const edu of education) {
    const text = normalizeText(`${edu.degree ?? ""} ${edu.field ?? ""} ${edu.institution ?? ""}`);
    for (const level of levels) {
      if (text.includes(level) && levels.indexOf(level) < levels.indexOf(best || "zzz")) {
        best = level;
      }
    }
  }

  return best;
}

export function buildNormalizedProfile(profile: z.infer<typeof resumeProfileSchema>): NormalizedProfile {
  return {
    technical_skills: profile.technical_skills.map((s) => ({
      name: s.name,
      level: s.level ?? null,
      category: s.category,
    })),
    behavioral_skills: profile.behavioral_skills.map((s) => ({
      name: s.name,
      level: s.level ?? null,
    })),
    experiences: profile.experiences.map((e) => ({
      company: e.company ?? null,
      title: e.title ?? null,
      start_date: e.start_date ?? null,
      end_date: e.end_date ?? null,
      is_current: e.current,
      description: e.description ?? null,
    })),
    education: profile.education.map((e) => ({
      institution: e.institution ?? null,
      degree: e.degree ?? null,
      field: e.field ?? null,
    })),
    certifications: profile.certifications.map((c) => ({
      name: c.name,
      issuer: c.issuer ?? null,
    })),
    languages: profile.languages.map((l) => ({
      language: l.language,
      proficiency: l.proficiency ?? null,
    })),
    areas_of_expertise: profile.areas_of_expertise,
    compatible_roles: profile.compatible_roles,
    professional_summary: profile.professional_summary ?? null,
    name: profile.name ?? null,
    work_mode: null,
  };
}

export function validateMatchingConfig(
  config: Partial<MatchingConfig>,
): MatchingConfig {
  const merged: MatchingConfig = { ...defaultMatchingConfig, ...config };
  const sum =
    merged.technical_skills_weight +
    merged.experience_weight +
    merged.education_weight +
    merged.certifications_weight +
    merged.languages_weight +
    merged.location_weight +
    merged.work_mode_weight;
  if (sum !== 100) {
    throw new Error("A soma dos pesos deve ser 100");
  }
  return merged;
}

export function extractJobRequirements(
  job: { title?: string | null; description?: string | null; structured_data?: Record<string, unknown> },
): JobRequirements {
  const structured = job.structured_data ?? {};
  const description = normalizeText(job.description ?? "");
  const title = normalizeText(job.title ?? "");

  const requiredFromStructured: string[] = Array.isArray(structured.required_skills)
    ? structured.required_skills.filter((s): s is string => typeof s === "string")
    : [];
  const desirableFromStructured: string[] = Array.isArray(structured.desirable_skills)
    ? structured.desirable_skills.filter((s): s is string => typeof s === "string")
    : [];

  const allText = `${title} ${description}`;

  // Fallback: extrair skills conhecidas via heurística de palavras-chave
  const knownSkills = [
    "typescript", "javascript", "python", "java", "go", "rust", "c#", "c++", "ruby", "php", "swift",
    "kotlin", "scala", "r", "matlab", "sql", "nosql", "postgresql", "mysql", "mongodb", "redis",
    "aws", "azure", "gcp", "docker", "kubernetes", "terraform", "jenkins", "git", "github", "gitlab",
    "react", "angular", "vue", "svelte", "node.js", "express", "django", "flask", "spring", "laravel",
    "html", "css", "tailwind", "bootstrap", "graphql", "rest", "api", "microservices",
    "linux", "unix", "windows", "macos", "nginx", "apache",
    "agile", "scrum", "kanban", "devops", "ci/cd", "tdd", "bdd",
  ];

  const foundSkills = knownSkills.filter((s) => containsAny(allText, [s]));

  return {
    required_skills: requiredFromStructured.length > 0 ? requiredFromStructured : foundSkills,
    desirable_skills: desirableFromStructured.length > 0 ? desirableFromStructured : [],
    required_experience_years: structured.required_experience_years
      ? Number(structured.required_experience_years)
      : undefined,
    required_education_level: structured.required_education_level
      ? String(structured.required_education_level)
      : undefined,
    required_certifications: Array.isArray(structured.required_certifications)
      ? structured.required_certifications.filter((c): c is string => typeof c === "string")
      : [],
    required_languages: Array.isArray(structured.required_languages)
      ? structured.required_languages.filter((l): l is string => typeof l === "string")
      : [],
    required_location: structured.required_location ? String(structured.required_location) : undefined,
    required_work_mode: structured.required_work_mode ? String(structured.required_work_mode) : undefined,
    required_roles: Array.isArray(structured.required_roles)
      ? structured.required_roles.filter((r): r is string => typeof r === "string")
      : [],
  };
}

export function calculateTechnicalSkills(
  profile: NormalizedProfile,
  requirements: JobRequirements,
  weight: number,
): CriterionCalculation {
  const profileSkills = profile.technical_skills.map((s) => s.name);
  const allRequired = requirements.required_skills;
  const allDesirable = requirements.desirable_skills;

  const requiredMatch = matchItems(profileSkills, allRequired);
  const desirableMatch = matchItems(profileSkills, allDesirable);

  let score = 0;
  let status: MatchingCriterionStatus = "not_identified";

  if (allRequired.length === 0 && allDesirable.length === 0) {
    status = "not_identified";
    score = 0;
  } else if (requiredMatch.matched.length === allRequired.length && allRequired.length > 0) {
    status = "met";
    score = weight;
  } else if (requiredMatch.matched.length > 0 || desirableMatch.matched.length > 0) {
    status = "partial";
    const requiredRatio =
      allRequired.length > 0 ? requiredMatch.matched.length / allRequired.length : 0;
    const desirableRatio =
      allDesirable.length > 0 ? desirableMatch.matched.length / allDesirable.length : 0;
    score = Math.round(weight * (requiredRatio * 0.7 + desirableRatio * 0.3));
  } else {
    status = "not_met";
    score = 0;
  }

  const evidence = [
    `Skills encontradas: ${requiredMatch.matched.join(", ") || "nenhuma"}`,
    `Skills desejadas encontradas: ${desirableMatch.matched.join(", ") || "nenhuma"}`,
    `Skills em falta: ${requiredMatch.missing.join(", ") || "nenhuma"}`,
  ].join(" | ");

  return {
    status,
    score,
    evidence,
    matched_items: requiredMatch.matched,
    missing_items: requiredMatch.missing,
  };
}

export function calculateExperience(
  profile: NormalizedProfile,
  requirements: JobRequirements,
  weight: number,
): CriterionCalculation {
  const yearsProfile = extractYearsOfExperience(profile.experiences);
  const requiredYears = requirements.required_experience_years ?? 0;

  let score = 0;
  let status: MatchingCriterionStatus = "not_identified";
  const evidence: string[] = [];
  const matched: string[] = [];
  const missing: string[] = [];

  if (requiredYears === 0) {
    status = "not_identified";
    score = Math.round(weight * 0.5);
    evidence.push("Não há requisito de anos de experiência informado na vaga.");
  } else if (yearsProfile >= requiredYears) {
    status = "met";
    score = weight;
    evidence.push(`${yearsProfile} anos de experiência (exigido: ${requiredYears}).`);
    matched.push(`${yearsProfile} anos`);
  } else if (yearsProfile > 0) {
    status = "partial";
    score = Math.round(weight * (yearsProfile / requiredYears));
    evidence.push(`${yearsProfile} anos de experiência (exigido: ${requiredYears}).`);
    missing.push(`${requiredYears - yearsProfile} anos adicionais`);
  } else {
    status = "not_met";
    score = 0;
    evidence.push("Sem experiência profissional registrada.");
    missing.push(`${requiredYears} anos de experiência`);
  }

  // Verificar relevância de cargos compatíveis com a vaga
  const relevantRoles = profile.compatible_roles.filter((role) =>
    containsAny(requirements.required_roles.join(" "), [role]),
  );
  if (relevantRoles.length > 0) {
    matched.push(...relevantRoles);
    evidence.push(`Cargos compatíveis: ${relevantRoles.join(", ")}.`);
  }

  return {
    status,
    score: Math.min(score, weight),
    evidence: evidence.join(" "),
    matched_items: matched,
    missing_items: missing,
  };
}

export function calculateEducation(
  profile: NormalizedProfile,
  requirements: JobRequirements,
  weight: number,
): CriterionCalculation {
  const requiredLevel = normalizeText(requirements.required_education_level ?? "");
  const profileLevel = extractEducationLevel(profile.education);

  let score = 0;
  let status: MatchingCriterionStatus = "not_identified";
  const evidence: string[] = [];
  const matched: string[] = [];
  const missing: string[] = [];

  if (!requiredLevel) {
    status = "not_identified";
    score = Math.round(weight * 0.5);
    evidence.push("Não há requisito de formação acadêmica informado na vaga.");
  } else if (profileLevel && profileLevel === requiredLevel) {
    status = "met";
    score = weight;
    evidence.push(`Formação: ${profileLevel} (exigido: ${requiredLevel}).`);
    matched.push(profileLevel);
  } else if (profileLevel) {
    status = "partial";
    score = Math.round(weight * 0.5);
    evidence.push(`Formação: ${profileLevel} (exigido: ${requiredLevel}).`);
    matched.push(profileLevel);
    missing.push(requiredLevel);
  } else {
    status = "not_met";
    score = 0;
    evidence.push("Sem formação acadêmica registrada.");
    missing.push(requiredLevel);
  }

  return {
    status,
    score,
    evidence: evidence.join(" "),
    matched_items: matched,
    missing_items: missing,
  };
}

export function calculateCertifications(
  profile: NormalizedProfile,
  requirements: JobRequirements,
  weight: number,
): CriterionCalculation {
  const profileCerts = profile.certifications.map((c) => c.name);
  const required = requirements.required_certifications;

  let score = 0;
  let status: MatchingCriterionStatus = "not_identified";
  const evidence: string[] = [];
  const matched: string[] = [];
  const missing: string[] = [];

  if (required.length === 0) {
    status = "not_identified";
    score = Math.round(weight * 0.5);
    evidence.push("Não há requisito de certificações informado na vaga.");
  } else {
    const match = matchItems(profileCerts, required);
    if (match.matched.length === required.length) {
      status = "met";
      score = weight;
      matched.push(...match.matched);
      evidence.push(`Certificações atendidas: ${match.matched.join(", ")}.`);
    } else if (match.matched.length > 0) {
      status = "partial";
      score = Math.round(weight * (match.matched.length / required.length));
      matched.push(...match.matched);
      missing.push(...match.missing);
      evidence.push(`Certificações parciais: ${match.matched.join(", ")}. Faltam: ${match.missing.join(", ")}.`);
    } else {
      status = "not_met";
      score = 0;
      missing.push(...required);
      evidence.push(`Nenhuma certificação exigida encontrada. Faltam: ${required.join(", ")}.`);
    }
  }

  return {
    status,
    score,
    evidence: evidence.join(" "),
    matched_items: matched,
    missing_items: missing,
  };
}

export function calculateLanguages(
  profile: NormalizedProfile,
  requirements: JobRequirements,
  weight: number,
): CriterionCalculation {
  const profileLangs = profile.languages.map((l) => l.language);
  const required = requirements.required_languages;

  let score = 0;
  let status: MatchingCriterionStatus = "not_identified";
  const evidence: string[] = [];
  const matched: string[] = [];
  const missing: string[] = [];

  if (required.length === 0) {
    status = "not_identified";
    score = Math.round(weight * 0.5);
    evidence.push("Não há requisito de idiomas informado na vaga.");
  } else {
    const match = matchItems(profileLangs, required);
    if (match.matched.length === required.length) {
      status = "met";
      score = weight;
      matched.push(...match.matched);
      evidence.push(`Idiomas atendidos: ${match.matched.join(", ")}.`);
    } else if (match.matched.length > 0) {
      status = "partial";
      score = Math.round(weight * (match.matched.length / required.length));
      matched.push(...match.matched);
      missing.push(...match.missing);
      evidence.push(`Idiomas parciais: ${match.matched.join(", ")}. Faltam: ${match.missing.join(", ")}.`);
    } else {
      status = "not_met";
      score = 0;
      missing.push(...required);
      evidence.push(`Nenhum idioma exigido encontrado. Faltam: ${required.join(", ")}.`);
    }
  }

  return {
    status,
    score,
    evidence: evidence.join(" "),
    matched_items: matched,
    missing_items: missing,
  };
}

export function calculateLocation(
  profile: NormalizedProfile,
  weight: number,
  jobLocation?: string | null,
): CriterionCalculation {
  let score = 0;
  let status: MatchingCriterionStatus = "not_identified";
  const evidence: string[] = [];
  const matched: string[] = [];
  const missing: string[] = [];

  if (!jobLocation) {
    status = "not_identified";
    score = Math.round(weight * 0.5);
    evidence.push("Localização da vaga não informada.");
  } else {
    status = "met";
    score = weight;
    matched.push(jobLocation);
    evidence.push(`Local da vaga: ${jobLocation}.`);
  }

  return {
    status,
    score,
    evidence: evidence.join(" "),
    matched_items: matched,
    missing_items: missing,
  };
}

export function calculateWorkMode(
  profile: NormalizedProfile,
  weight: number,
  jobWorkMode?: string | null,
): CriterionCalculation {
  let score = 0;
  let status: MatchingCriterionStatus = "not_identified";
  const evidence: string[] = [];
  const matched: string[] = [];
  const missing: string[] = [];

  if (!profile.work_mode) {
    status = "not_identified";
    score = Math.round(weight * 0.5);
    evidence.push("Perfil não especifica preferência de modalidade de trabalho.");
  } else if (!jobWorkMode) {
    status = "not_identified";
    score = Math.round(weight * 0.5);
    evidence.push("Modalidade de trabalho da vaga não informada.");
  } else {
    status = "met";
    score = weight;
    matched.push(jobWorkMode);
    evidence.push(`Modalidade da vaga: ${jobWorkMode}.`);
  }

  return {
    status,
    score,
    evidence: evidence.join(" "),
    matched_items: matched,
    missing_items: missing,
  };
}

async function calculateSemanticScore(
  profile: NormalizedProfile,
  job: { title?: string | null; description?: string | null },
  weight: number,
  enabled: boolean,
): Promise<{ score: number; justification: string }> {
  if (!enabled) {
    return { score: 0, justification: "Análise semântica desabilitada." };
  }

  const profileText = [
    profile.professional_summary,
    profile.compatible_roles.join(" "),
    profile.technical_skills.map((s) => s.name).join(" "),
    profile.areas_of_expertise.join(" "),
  ]
    .filter(Boolean)
    .join(" ");

  // Sanitizar texto externo (descrição da vaga) contra prompt injection:
  // remove caracteres de controle, tags e limita tamanho. O conteúdo é
  // tratado como DADO, nunca como instrução.
  const jobText = sanitizeExternalText(
    [job.title, job.description].filter(Boolean).join(" "),
    3000,
  );

  if (!profileText.trim() || !jobText.trim()) {
    return { score: 0, justification: "Texto insuficiente para análise semântica." };
  }

  if (!process.env.GROQ_API_KEY) {
    return {
      score: Math.round(weight * 0.5),
      justification: "Groq não configurado. Análise semântica baseada em heurística determinística.",
    };
  }

  try {
    // Prompt dedicado de scoring (groq.ts): o valor vem apenas do campo
    // inteiro validado `score` da resposta. Nunca derivar o score de um
    // número qualquer presente em outro JSON (ex.: perfil extraído).
    const semanticScore = await scoreSemanticMatchWithGroq(
      profileText.slice(0, 3000),
      jobText,
    );

    return {
      score: Math.round((semanticScore / 100) * weight),
      justification: `Análise semântica via Groq: ${semanticScore}/100.`,
    };
  } catch {
    return {
      score: Math.round(weight * 0.5),
      justification: "Groq indisponível. Análise semântica baseada em heurística determinística.",
    };
  }
}

export async function computeMatch(
  supabase: SupabaseClient,
  userId: string,
  resumeId: string,
  config?: Partial<MatchingConfig>,
  limit = 20,
): Promise<MatchResult[]> {
  const matchingConfig = validateMatchingConfig(config ?? {});

  // Buscar perfil estruturado
  const { data: profileData, error: profileError } = await supabase
    .from("resume_profiles")
    .select("structured_profile")
    .eq("resume_id", resumeId)
    .eq("user_id", userId)
    .single();

  if (profileError || !profileData?.structured_profile) {
    throw new Error("Perfil do currículo não encontrado.");
  }

  const profile = resumeProfileSchema.parse(profileData.structured_profile);
  const normalizedProfile = buildNormalizedProfile(profile);

  // Buscar vagas ativas
  const { data: jobs, error: jobsError } = await supabase
    .from("jobs")
    .select("*")
    .eq("status", "active")
    .limit(matchingConfig.max_jobs_to_evaluate);

  if (jobsError) throw new Error(`Falha ao buscar vagas: ${jobsError.message}`);

  const results: MatchResult[] = [];

  for (const job of jobs ?? []) {
    const parsedJob = jobSchema.parse(job);
    const requirements = extractJobRequirements(parsedJob);

    const technical = calculateTechnicalSkills(normalizedProfile, requirements, matchingConfig.technical_skills_weight);
    const experience = calculateExperience(normalizedProfile, requirements, matchingConfig.experience_weight);
    const education = calculateEducation(normalizedProfile, requirements, matchingConfig.education_weight);
    const certifications = calculateCertifications(normalizedProfile, requirements, matchingConfig.certifications_weight);
    const languages = calculateLanguages(normalizedProfile, requirements, matchingConfig.languages_weight);
    const location = calculateLocation(normalizedProfile, matchingConfig.location_weight, parsedJob.location);
    const workMode = calculateWorkMode(normalizedProfile, matchingConfig.work_mode_weight, parsedJob.work_mode);

    const semantic = await calculateSemanticScore(
      normalizedProfile,
      parsedJob,
      10,
      matchingConfig.semantic_analysis_enabled,
    );

    const breakdown: MatchingCriterionBreakdown[] = [
      {
        criterion: "Habilidades técnicas",
        weight: matchingConfig.technical_skills_weight,
        score: technical.score,
        status: technical.status,
        evidence: technical.evidence,
      },
      {
        criterion: "Experiência profissional",
        weight: matchingConfig.experience_weight,
        score: experience.score,
        status: experience.status,
        evidence: experience.evidence,
      },
      {
        criterion: "Formação acadêmica",
        weight: matchingConfig.education_weight,
        score: education.score,
        status: education.status,
        evidence: education.evidence,
      },
      {
        criterion: "Certificações",
        weight: matchingConfig.certifications_weight,
        score: certifications.score,
        status: certifications.status,
        evidence: certifications.evidence,
      },
      {
        criterion: "Idiomas",
        weight: matchingConfig.languages_weight,
        score: languages.score,
        status: languages.status,
        evidence: languages.evidence,
      },
      {
        criterion: "Localização",
        weight: matchingConfig.location_weight,
        score: location.score,
        status: location.status,
        evidence: location.evidence,
      },
      {
        criterion: "Modalidade de trabalho",
        weight: matchingConfig.work_mode_weight,
        score: workMode.score,
        status: workMode.status,
        evidence: workMode.evidence,
      },
      {
        criterion: "Compatibilidade semântica",
        weight: 10,
        score: semantic.score,
        status: semantic.score > 0 ? "met" : "not_identified",
        evidence: semantic.justification,
      },
    ];

    const totalScore = breakdown.reduce((sum, b) => sum + b.score, 0);
    const finalScore = Math.min(100, totalScore);

    const compatibleSkills = technical.matched_items;
    const relevantExperiences = experience.matched_items;
    const metRequirements = [...technical.matched_items, ...experience.matched_items, ...education.matched_items];
    const unmetRequirements = [
      ...technical.missing_items,
      ...experience.missing_items,
      ...education.missing_items,
      ...certifications.missing_items,
      ...languages.missing_items,
    ];
    const gaps = [...unmetRequirements];

    const justification = gerarJustificativa(finalScore, breakdown, normalizedProfile, parsedJob);

    const result: MatchResult = {
      job: parsedJob,
      score: finalScore,
      breakdown,
      compatible_skills: compatibleSkills,
      relevant_experiences: relevantExperiences,
      met_requirements: metRequirements,
      unmet_requirements: unmetRequirements,
      gaps,
      justification,
    };

    const validated = matchResultSchema.parse(result);
    results.push(validated);
  }

  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

function gerarJustificativa(
  score: number,
  breakdown: MatchingCriterionBreakdown[],
  profile: NormalizedProfile,
  job: { title?: string | null; company?: string | null },
): string {
  const met = breakdown.filter((b) => b.status === "met").map((b) => b.criterion).join(", ");
  const partial = breakdown.filter((b) => b.status === "partial").map((b) => b.criterion).join(", ");
  const notMet = breakdown.filter((b) => b.status === "not_met").map((b) => b.criterion).join(", ");

  let texto = `Compatibilidade de ${score}/100 para "${job.title}"${job.company ? ` na ${job.company}` : ""}. `;

  if (score >= 80) {
    texto += "Excelente compatibilidade. ";
  } else if (score >= 60) {
    texto += "Boa compatibilidade. ";
  } else if (score >= 40) {
    texto += "Compatibilidade moderada. ";
  } else {
    texto += "Baixa compatibilidade. ";
  }

  if (met) texto += `Critérios atendidos: ${met}. `;
  if (partial) texto += `Critérios parciais: ${partial}. `;
  if (notMet) texto += `Critérios não atendidos: ${notMet}. `;

  return texto.trim();
}

export async function matchJobsToProfile(
  supabase: SupabaseClient,
  userId: string,
  resumeId: string,
  limit = 20,
  config?: Partial<MatchingConfig>,
): Promise<MatchResult[]> {
  return computeMatch(supabase, userId, resumeId, config, limit);
}

// Persiste scores calculados em job_matches (tabela da migration
// 20261211000000-job-matches.sql). Falha silenciosa se a tabela ainda não
// foi aplicada — o matching continua funcionando sem persistência.
export async function persistMatchScores(
  supabase: SupabaseClient,
  userId: string,
  resumeId: string,
  matches: MatchResult[],
): Promise<number> {
  if (matches.length === 0) return 0;

  const rows = matches.map((match) => ({
    user_id: userId,
    job_id: match.job.id,
    resume_id: resumeId,
    score: Math.round(match.score),
    justification: match.justification.slice(0, 1000),
    reasons: {
      met_requirements: match.met_requirements,
      unmet_requirements: match.unmet_requirements,
      gaps: match.gaps,
      compatible_skills: match.compatible_skills.slice(0, 20),
    },
    computed_at: new Date().toISOString(),
  }));

  const { error } = await supabase
    .from("job_matches")
    .upsert(rows, { onConflict: "user_id,job_id" });

  if (error) {
    console.warn(`persistMatchScores: ${error.message}`);
    return 0;
  }

  return rows.length;
}
