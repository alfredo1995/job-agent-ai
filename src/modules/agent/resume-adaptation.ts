import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import type { Job } from "@/modules/job-discovery/schemas";

export interface AdaptedResume {
  profile: ResumeProfile;
  adaptations: {
    reordered_skills: string[];
    reordered_experiences: string[];
    emphasized_keywords: string[];
    match_notes: string[];
  };
}

function extractKeywords(text: string | null): string[] {
  if (!text) return [];
  const words = text
    .toLowerCase()
    .replace(/[^a-záêõç\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 3);
  return [...new Set(words)];
}

function scoreRelevance(
  item: { name: string },
  jobKeywords: string[],
): number {
  const itemWords = extractKeywords(item.name);
  let score = 0;
  for (const word of itemWords) {
    if (jobKeywords.includes(word)) score += 1;
  }
  return score;
}

export function adaptResumeForJob(
  profile: ResumeProfile,
  job: Job,
): AdaptedResume {
  const jobText = [
    job.title,
    job.company,
    job.description,
    job.location,
    ...(job.structured_data as Record<string, unknown> ?? {}).required_skills
      ? String(
          (job.structured_data as Record<string, unknown>)?.required_skills,
        )
      : "",
  ].join(" ");
  const jobKeywords = extractKeywords(jobText);

  const adaptations: AdaptedResume["adaptations"] = {
    reordered_skills: [],
    reordered_experiences: [],
    emphasized_keywords: jobKeywords.slice(0, 10),
    match_notes: [],
  };

  // 1. Reordenar habilidades técnicas por relevância (não inventar, apenas reordenar)
  const technicalSkills = [...(profile.technical_skills ?? [])];
  technicalSkills.sort((a, b) => scoreRelevance(b, jobKeywords) - scoreRelevance(a, jobKeywords));
  adaptations.reordered_skills = technicalSkills.map((s) => s.name);

  // 2. Reordenar experiências por relevância (não inventar, apenas reordenar)
  const experiences = [...(profile.experiences ?? [])];
  experiences.sort((a, b) => {
    const aText = [(a.title ?? ""), (a.company ?? ""), (a.description ?? "")].join(" ");
    const bText = [(b.title ?? ""), (b.company ?? ""), (b.description ?? "")].join(" ");
    const aKeywords = extractKeywords(aText);
    const bKeywords = extractKeywords(bText);
    const aScore = aKeywords.filter((w) => jobKeywords.includes(w)).length;
    const bScore = bKeywords.filter((w) => jobKeywords.includes(w)).length;
    return bScore - aScore;
  });
  adaptations.reordered_experiences = experiences.map((e) => e.title ?? "Sem título");

  // 3. Notas de match baseadas apenas em informações reais
  const matchedSkills = technicalSkills
    .filter((s) => scoreRelevance(s, jobKeywords) > 0)
    .map((s) => s.name);
  if (matchedSkills.length > 0) {
    adaptations.match_notes.push(`Habilidades relevantes para esta vaga: ${matchedSkills.join(", ")}.`);
  }

  const profileKeywords = [
    ...(profile.areas_of_expertise ?? []),
    ...(profile.compatible_roles ?? []),
  ];
  const matchedAreas = profileKeywords.filter((area) =>
    jobKeywords.some((kw) => area.toLowerCase().includes(kw) || kw.includes(area.toLowerCase())),
  );
  if (matchedAreas.length > 0) {
    adaptations.match_notes.push(`Áreas de atuação alinhadas: ${matchedAreas.join(", ")}.`);
  }

  const adaptedProfile: ResumeProfile = {
    ...profile,
    technical_skills: technicalSkills,
    experiences,
  };

  return {
    profile: adaptedProfile,
    adaptations,
  };
}
