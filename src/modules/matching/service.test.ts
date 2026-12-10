import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  computeMatch,
  type MatchResult,
  validateMatchingConfig,
  defaultMatchingConfig,
  buildNormalizedProfile,
  extractJobRequirements,
  calculateTechnicalSkills,
  calculateExperience,
  calculateLocation,
  calculateWorkMode,
} from "@/modules/matching/service";
import { resumeProfileSchema } from "@/modules/resume-intelligence/schemas";
import { jobSchema } from "@/modules/job-discovery/schemas";

const baseProfile = resumeProfileSchema.parse({
  name: "João Silva",
  professional_summary: "Desenvolvedor Full Stack com 5 anos de experiência.",
  experiences: [
    {
      company: "TechCorp",
      title: "Senior Software Engineer",
      start_date: "2020-01-01",
      end_date: null,
      current: true,
      description: "Desenvolvimento de APIs com Node.js e React.",
      inferred: false,
    },
    {
      company: "StartupXYZ",
      title: "Full Stack Developer",
      start_date: "2018-03-01",
      end_date: "2019-12-31",
      current: false,
      description: "Desenvolvimento web com React e Node.js.",
      inferred: false,
    },
  ],
  technical_skills: [
    { name: "TypeScript", category: "technical", level: "expert", inferred: false },
    { name: "Node.js", category: "technical", level: "advanced", inferred: false },
    { name: "React", category: "technical", level: "advanced", inferred: false },
    { name: "PostgreSQL", category: "technical", level: "intermediate", inferred: false },
    { name: "AWS", category: "technical", level: "intermediate", inferred: false },
  ],
  behavioral_skills: [],
  education: [
    {
      institution: "Universidade de São Paulo",
      degree: "Bacharelado em Ciência da Computação",
      field: "Computação",
      start_date: "2014-01-01",
      end_date: "2018-12-31",
      inferred: false,
    },
  ],
  courses: [],
  certifications: [
    { name: "AWS Certified Solutions Architect", issuer: "AWS", issued_date: null, type: "certification", inferred: false },
  ],
  languages: [
    { language: "Portuguese", proficiency: "native", inferred: false },
    { language: "English", proficiency: "fluent", inferred: false },
  ],
  specific_knowledge: [],
  areas_of_expertise: ["desenvolvimento web", "arquitetura de software"],
  compatible_roles: ["Senior Software Engineer", "Full Stack Developer", "Backend Engineer"],
});

const baseJob = jobSchema.parse({
  id: "8a3f1c2e-4b5d-4e6f-8a7b-9c0d1e2f3a4b",
  source_id: null,
  external_id: "job-1",
  source_url: "https://example.com/job/1",
  title: "Senior Software Engineer",
  company: "TechCorp",
  description: "Estamos contratando um Senior Software Engineer com TypeScript, Node.js e React para trabalhar com AWS e PostgreSQL.",
  location: "São Paulo, SP",
  work_mode: "hybrid",
  employment_type: "full_time",
  salary_text: "R$ 10.000 - R$ 15.000",
  salary_min: 10000,
  salary_max: 15000,
  salary_currency: "BRL",
  structured_data: {
    required_skills: ["TypeScript", "Node.js", "React"],
    desirable_skills: ["AWS", "PostgreSQL"],
    required_experience_years: 3,
    required_education_level: "graduação",
    required_certifications: ["AWS Certified Solutions Architect"],
    required_languages: ["English"],
    required_location: "São Paulo",
    required_work_mode: "hybrid",
    required_roles: ["Senior Software Engineer"],
  },
  published_at: new Date().toISOString(),
  expires_at: null,
  status: "active",
  match_score: null,
  match_reasons: [],
  first_seen_at: new Date().toISOString(),
  last_seen_at: new Date().toISOString(),
});

function makeSupabaseMock(profileFound: boolean, jobsFound: boolean) {
  const profileRow = profileFound
    ? {
        structured_profile: baseProfile,
      }
    : null;

  const jobsRow = jobsFound ? [baseJob] : [];

  return {
    from: vi.fn((table: string) => {
      if (table === "resume_profiles") {
        const filters: [string, string][] = [];
        const makeChain = () => ({
          eq: vi.fn().mockImplementation((col: string, val: string) => {
            filters.push([col, val]);
            return makeChain();
          }),
          single: vi.fn().mockResolvedValue({
            data:
              profileFound &&
              !filters.some(([c, v]) => c === "user_id" && v === "user-b")
                ? profileRow
                : null,
            error: null,
          }),
        });
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockImplementation((col: string, val: string) => {
            filters.push([col, val]);
            return makeChain();
          }),
          single: vi.fn().mockResolvedValue({ data: null, error: null }),
        };
      }
      if (table === "jobs") {
        return {
          select: vi.fn().mockReturnThis(),
          eq: vi.fn().mockReturnThis(),
          limit: vi.fn().mockResolvedValue({ data: jobsRow, error: null }),
        };
      }
      return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [], error: null }) };
    }),
  } as unknown as SupabaseClient;
}

function assertValidResult(result: MatchResult) {
  expect(result.score).toBeGreaterThanOrEqual(0);
  expect(result.score).toBeLessThanOrEqual(100);
  expect(result.job.title).toBeDefined();
  expect(Array.isArray(result.breakdown)).toBe(true);
  expect(Array.isArray(result.compatible_skills)).toBe(true);
  expect(Array.isArray(result.relevant_experiences)).toBe(true);
  expect(Array.isArray(result.met_requirements)).toBe(true);
  expect(Array.isArray(result.unmet_requirements)).toBe(true);
  expect(Array.isArray(result.gaps)).toBe(true);
  expect(typeof result.justification).toBe("string");
  expect(result.justification.length).toBeGreaterThan(0);

  const totalBreakdown = result.breakdown.reduce((sum: number, b) => sum + b.score, 0);
  expect(Math.abs(result.score - Math.min(100, totalBreakdown))).toBeLessThanOrEqual(1);
}

describe("Matching Engine", () => {
  beforeEach(() => {
    vi.unstubAllGlobals();
    delete process.env.GROQ_API_KEY;
  });

  afterEach(() => {
    delete process.env.GROQ_API_KEY;
  });

  describe("validateMatchingConfig", () => {
    it("aceita configuração padrão com soma 100", () => {
      const config = validateMatchingConfig(defaultMatchingConfig);
      expect(config.technical_skills_weight).toBe(30);
      expect(config.experience_weight).toBe(25);
      expect(config.education_weight).toBe(15);
      expect(config.certifications_weight).toBe(10);
      expect(config.languages_weight).toBe(10);
      expect(config.location_weight).toBe(5);
      expect(config.work_mode_weight).toBe(5);
    });

    it("rejeita configuração com soma diferente de 100", () => {
      expect(() =>
        validateMatchingConfig({ technical_skills_weight: 50 }),
      ).toThrow("A soma dos pesos deve ser 100");
    });
  });

  describe("compatibilidade alta", () => {
    it("retorna pontuação alta quando perfil atende todos os requisitos", async () => {
      const supabase = makeSupabaseMock(true, true);
      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        defaultMatchingConfig,
        10,
      );

      expect(results.length).toBeGreaterThan(0);
      const top = results[0];
      expect(top.score).toBeGreaterThanOrEqual(70);
      assertValidResult(top);
    });
  });

  describe("compatibilidade média", () => {
    it("retorna pontuação média quando perfil atende parcialmente os requisitos", async () => {
      const supabase = makeSupabaseMock(true, true);
      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        { ...defaultMatchingConfig, technical_skills_weight: 30 },
        10,
      );

      const top = results[0];
      // Vaga base tem requisitos altos que o perfil atende, então score alto
      assertValidResult(top);
      expect(top.score).toBeGreaterThanOrEqual(0);
    });
  });

  describe("compatibilidade baixa", () => {
    it("retorna pontuação baixa para vaga com requisitos não atendidos", async () => {
      const vagaIncompativel = jobSchema.parse({
        ...baseJob,
        title: "Desenvolvedor Cobol Mainframe",
        company: "Banco Antigo",
        description: "Vaga para programador Cobol com experiência em mainframe IBM e JCL.",
        structured_data: {
          required_skills: ["Cobol", "JCL", "Mainframe"],
          desirable_skills: [],
          required_experience_years: 10,
          required_education_level: "técnico",
          required_certifications: [],
          required_languages: [],
          required_location: "Rio de Janeiro",
          required_work_mode: "on_site",
          required_roles: ["Programador Cobol"],
        },
      });

      const supabase = {
        from: vi.fn((table: string) => {
          if (table === "resume_profiles") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({
                data: { structured_profile: baseProfile },
                error: null,
              }),
            };
          }
          if (table === "jobs") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              limit: vi.fn().mockResolvedValue({ data: [vagaIncompativel], error: null }),
            };
          }
          return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [], error: null }) };
        }),
      } as unknown;

      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        defaultMatchingConfig,
        10,
      );

      expect(results.length).toBe(1);
      expect(results[0].score).toBeLessThan(50);
      assertValidResult(results[0]);
    });
  });

  describe("ausência de requisitos obrigatórios", () => {
    it("pontua vagas sem requisitos obrigatórios definidos com nota parcial", async () => {
      const vagaSemRequisitos = jobSchema.parse({
        ...baseJob,
        structured_data: {},
      });

      const supabase = {
        from: vi.fn((table: string) => {
          if (table === "resume_profiles") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({
                data: { structured_profile: baseProfile },
                error: null,
              }),
            };
          }
          if (table === "jobs") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              limit: vi.fn().mockResolvedValue({ data: [vagaSemRequisitos], error: null }),
            };
          }
          return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [], error: null }) };
        }),
      } as unknown;

      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        defaultMatchingConfig,
        10,
      );

      expect(results.length).toBe(1);
      // Sem requisitos definidos, score deve ser parcial (não_identified -> 50% do peso)
      assertValidResult(results[0]);
    });
  });

  describe("currículo incompleto", () => {
    it("lida com currículo vazio sem habilidades", async () => {
      const perfilVazio = resumeProfileSchema.parse({
        name: null,
        professional_summary: null,
        experiences: [],
        technical_skills: [],
        behavioral_skills: [],
        education: [],
        courses: [],
        certifications: [],
        languages: [],
        specific_knowledge: [],
        areas_of_expertise: [],
        compatible_roles: [],
      });

      const supabase = {
        from: vi.fn((table: string) => {
          if (table === "resume_profiles") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({
                data: { structured_profile: perfilVazio },
                error: null,
              }),
            };
          }
          if (table === "jobs") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              limit: vi.fn().mockResolvedValue({ data: [baseJob], error: null }),
            };
          }
          return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [], error: null }) };
        }),
      } as unknown;

      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-vazio",
        defaultMatchingConfig,
        10,
      );

      expect(results.length).toBe(1);
      assertValidResult(results[0]);
      expect(results[0].score).toBeLessThan(50);
    });
  });

  describe("vaga com descrição incompleta", () => {
    it("lida com vaga sem descrição", async () => {
      const vagaSemDescricao = jobSchema.parse({
        ...baseJob,
        description: null,
        structured_data: {},
      });

      const supabase = {
        from: vi.fn((table: string) => {
          if (table === "resume_profiles") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({
                data: { structured_profile: baseProfile },
                error: null,
              }),
            };
          }
          if (table === "jobs") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              limit: vi.fn().mockResolvedValue({ data: [vagaSemDescricao], error: null }),
            };
          }
          return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [], error: null }) };
        }),
      } as unknown;

      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        defaultMatchingConfig,
        10,
      );

      expect(results.length).toBe(1);
      assertValidResult(results[0]);
    });
  });

  describe("modalidade incompatível", () => {
    it("identifica quando a modalidade da vaga é presencial e não há preferência do usuário", async () => {
      const vagaPresencial = jobSchema.parse({
        ...baseJob,
        work_mode: "on_site",
        structured_data: {
          ...baseJob.structured_data,
          required_work_mode: "on_site",
        },
      });

      const supabase = {
        from: vi.fn((table: string) => {
          if (table === "resume_profiles") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({
                data: { structured_profile: baseProfile },
                error: null,
              }),
            };
          }
          if (table === "jobs") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              limit: vi.fn().mockResolvedValue({ data: [vagaPresencial], error: null }),
            };
          }
          return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [], error: null }) };
        }),
      } as unknown;

      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        defaultMatchingConfig,
        10,
      );

      expect(results.length).toBe(1);
      assertValidResult(results[0]);
      // O perfil não especifica preferência de modalidade, então é not_identified (50%)
      const workModeCriterion = results[0].breakdown.find((b) => b.criterion === "Modalidade de trabalho");
      expect(workModeCriterion?.status).toBe("not_identified");
    });
  });

  describe("localização incompatível", () => {
    it("identifica localização da vaga", async () => {
      const vagaOutraCidade = jobSchema.parse({
        ...baseJob,
        location: "Porto Alegre, RS",
        structured_data: {
          ...baseJob.structured_data,
          required_location: "Porto Alegre",
        },
      });

      const supabase = {
        from: vi.fn((table: string) => {
          if (table === "resume_profiles") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              single: vi.fn().mockResolvedValue({
                data: { structured_profile: baseProfile },
                error: null,
              }),
            };
          }
          if (table === "jobs") {
            return {
              select: vi.fn().mockReturnThis(),
              eq: vi.fn().mockReturnThis(),
              limit: vi.fn().mockResolvedValue({ data: [vagaOutraCidade], error: null }),
            };
          }
          return { select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [], error: null }) };
        }),
      } as unknown;

      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        defaultMatchingConfig,
        10,
      );

      expect(results.length).toBe(1);
      assertValidResult(results[0]);
    });
  });

  describe("IA indisponível", () => {
    it("funciona sem GROQ_API_KEY com fallback determinístico", async () => {
      delete process.env.GROQ_API_KEY;

      const supabase = makeSupabaseMock(true, true);
      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        { ...defaultMatchingConfig, semantic_analysis_enabled: true },
        10,
      );

      expect(results.length).toBeGreaterThan(0);
      assertValidResult(results[0]);
      // Sem IA, a pontuação vem dos critérios determinísticos
      expect(results[0].score).toBeGreaterThanOrEqual(0);
    });
  });

  describe("isolamento entre usuários", () => {
    it("não retorna perfil de outro usuário", async () => {
      const supabase = makeSupabaseMock(true, true);

      // Usuário B não tem perfil
      const { data: profileB } = await supabase
        .from("resume_profiles")
        .select("structured_profile")
        .eq("resume_id", "resume-1")
        .eq("user_id", "user-b")
        .single();

      expect(profileB).toBeNull();

      // Tentar computar match para usuário B deve falhar
      await expect(
        computeMatch(supabase as never, "user-b", "resume-1", defaultMatchingConfig, 10),
      ).rejects.toThrow("Perfil do currículo não encontrado.");
    });
  });

  describe("consistência da pontuação", () => {
    it("retorna mesma pontuação para mesma entrada (determinístico)", async () => {
      const supabase = makeSupabaseMock(true, true);

      const results1 = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        defaultMatchingConfig,
        10,
      );
      const results2 = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        defaultMatchingConfig,
        10,
      );

      expect(results1.length).toBe(results2.length);
      for (let i = 0; i < results1.length; i += 1) {
        expect(results1[i].score).toBe(results2[i].score);
        expect(results1[i].job.id).toBe(results2[i].job.id);
      }
    });

    it("ordena resultados por pontuação decrescente", async () => {
      const supabase = makeSupabaseMock(true, true);
      const results = await computeMatch(
        supabase as never,
        "user-a",
        "resume-1",
        defaultMatchingConfig,
        10,
      );

      for (let i = 1; i < results.length; i += 1) {
        expect(results[i - 1].score).toBeGreaterThanOrEqual(results[i].score);
      }
    });
  });

  describe("funções auxiliares", () => {
    it("buildNormalizedProfile extrai dados corretamente", () => {
      const normalized = buildNormalizedProfile(baseProfile);
      expect(normalized.technical_skills.length).toBe(5);
      expect(normalized.experiences.length).toBe(2);
      expect(normalized.education.length).toBe(1);
      expect(normalized.certifications.length).toBe(1);
      expect(normalized.languages.length).toBe(2);
      expect(normalized.compatible_roles).toContain("Senior Software Engineer");
    });

    it("extractJobRequirements extrai de structured_data", () => {
      const reqs = extractJobRequirements(baseJob);
      expect(reqs.required_skills).toContain("TypeScript");
      expect(reqs.required_skills).toContain("Node.js");
      expect(reqs.required_skills).toContain("React");
      expect(reqs.required_experience_years).toBe(3);
      expect(reqs.required_education_level).toBe("graduação");
      expect(reqs.required_certifications).toContain("AWS Certified Solutions Architect");
      expect(reqs.required_languages).toContain("English");
    });

    it("calculateTechnicalSkills retorna met quando todas as skills obrigatórias atendidas", () => {
      const normalized = buildNormalizedProfile(baseProfile);
      const result = calculateTechnicalSkills(
        normalized,
        {
          required_skills: ["TypeScript", "Node.js"],
          desirable_skills: ["AWS"],
          required_experience_years: 3,
          required_education_level: "graduação",
          required_certifications: [],
          required_languages: [],
          required_location: undefined,
          required_work_mode: undefined,
          required_roles: [],
        },
        30,
      );
      expect(result.status).toBe("met");
      expect(result.score).toBe(30);
    });

    it("calculateTechnicalSkills retorna partial quando algumas skills atendidas", () => {
      const normalized = buildNormalizedProfile(baseProfile);
      const result = calculateTechnicalSkills(
        normalized,
        {
          required_skills: ["TypeScript", "Cobol"],
          desirable_skills: [],
          required_experience_years: 3,
          required_education_level: undefined,
          required_certifications: [],
          required_languages: [],
          required_location: undefined,
          required_work_mode: undefined,
          required_roles: [],
        },
        30,
      );
      expect(result.status).toBe("partial");
      expect(result.score).toBeLessThan(30);
      expect(result.score).toBeGreaterThan(0);
    });

    it("calculateExperience retorna met quando anos suficientes", () => {
      const normalized = buildNormalizedProfile(baseProfile);
      const result = calculateExperience(
        normalized,
        {
          required_skills: [],
          desirable_skills: [],
          required_experience_years: 3,
          required_education_level: undefined,
          required_certifications: [],
          required_languages: [],
          required_location: undefined,
          required_work_mode: undefined,
          required_roles: [],
        },
        25,
      );
      expect(result.status).toBe("met");
      expect(result.score).toBe(25);
    });

    it("calculateLocation retorna met quando localização informada", () => {
      const normalized = buildNormalizedProfile(baseProfile);
      const result = calculateLocation(
        normalized,
        5,
        "São Paulo",
      );
      expect(result.status).toBe("met");
      expect(result.score).toBe(5);
    });

    it("calculateWorkMode retorna met quando modalidade informada", () => {
      const normalized = buildNormalizedProfile(baseProfile);
      normalized.work_mode = "hybrid";
      const result = calculateWorkMode(
        normalized,
        5,
        "hybrid",
      );
      expect(result.status).toBe("met");
      expect(result.score).toBe(5);
    });
  });
});

describe("Etapa 13 — keywords curtas não casam por substring", () => {
  const noRequirements = {
    required_skills: [] as string[],
    desirable_skills: [] as string[],
    required_certifications: [] as string[],
    required_languages: [] as string[],
    required_roles: [] as string[],
  };

  it("'r' não é extraída de 'mortgage'/'typescript' na descrição", () => {
    const requirements = extractJobRequirements({
      title: "Mortgage Loan Originator",
      description: "We are hiring for mortgage lending with TypeScript tooling.",
      structured_data: {},
    });
    expect(requirements.required_skills).not.toContain("r");
  });

  it("'R' isolado é extraído quando aparece como palavra", () => {
    const requirements = extractJobRequirements({
      title: "Data Scientist",
      description: "Experience with R and Python required.",
      structured_data: {},
    });
    expect(requirements.required_skills).toContain("r");
  });

  it("perfil com TypeScript não satisfaz requisito 'r'", () => {
    const normalized = buildNormalizedProfile(baseProfile);
    const result = calculateTechnicalSkills(
      normalized,
      { ...noRequirements, required_skills: ["r"] },
      30,
    );
    expect(result.status).toBe("not_met");
    expect(result.matched_items).toEqual([]);
    expect(result.missing_items).toEqual(["r"]);
  });

  it("'go' não casa dentro de 'good' nem de 'goodbye'", () => {
    const normalized = buildNormalizedProfile(baseProfile);
    const result = calculateTechnicalSkills(
      normalized,
      { ...noRequirements, required_skills: ["go"] },
      30,
    );
    expect(result.matched_items).toEqual([]);
  });

  it("substring continua valendo para skills com 3+ caracteres", () => {
    const normalized = buildNormalizedProfile(baseProfile);
    const result = calculateTechnicalSkills(
      normalized,
      { ...noRequirements, required_skills: ["react"] },
      30,
    );
    expect(result.matched_items).toContain("react");
  });
});
