import { describe, expect, it } from "vitest";
import { resumeProfileSchema } from "@/modules/resume-intelligence/schemas";

describe("resume profile schema", () => {
  it("aceita um perfil estruturado completo sem inventar dados", () => {
    const result = resumeProfileSchema.safeParse({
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

    expect(result.success).toBe(true);
  });

  it("rejeita respostas da IA com campos obrigatórios ausentes", () => {
    const result = resumeProfileSchema.safeParse({
      name: "Teste",
      experiences: [],
    });

    expect(result.success).toBe(false);
  });
});
