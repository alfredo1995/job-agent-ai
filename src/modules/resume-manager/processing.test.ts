import { describe, expect, it, vi } from "vitest";
import { persistResumeProfile } from "@/modules/resume-manager/processing";

describe("resume persistence", () => {
  it("falha explicitamente quando o banco rejeita o perfil", async () => {
    const profile = {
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
    };

    const supabase = {
      from: vi.fn((table: string) => ({
        delete: vi.fn(() => ({
          eq: vi.fn().mockResolvedValue({
            error: table === "resume_experiences"
              ? { message: "database unavailable" }
              : null,
          }),
        })),
      })),
    };

    await expect(
      persistResumeProfile(
        supabase as never,
        "resume-id",
        "user-id",
        profile,
        false,
      ),
    ).rejects.toThrow("Falha ao persistir experiências");
  });
});
