import { describe, expect, it } from "vitest";
import {
  PlatformAdapterRegistry,
  type PlatformAdapter,
  type PlatformAdapterId,
} from "./index";
import type { Job } from "@/modules/job-discovery/schemas";
import type { ResumeProfile } from "@/modules/resume-intelligence/schemas";
import type { MatchResult } from "@/modules/matching/schemas";

function stubAdapter(id: PlatformAdapterId, supported: boolean): PlatformAdapter {
  return {
    id,
    name: id,
    checkSupport: async () => ({ supported }),
    validateRequirements: async () => ({ valid: true, missing_requirements: [], warnings: [] }),
    prepareDocuments: async () => ({ adapted_resume_id: null, cover_letter: null, additional_files: [] }),
    submit: async () => {
      throw new Error("not used");
    },
  } as PlatformAdapter;
}

const job = {} as Job;
const profile = {} as ResumeProfile;
const match = {} as MatchResult;

describe("PlatformAdapterRegistry.selectBestAdapter", () => {
  it("prefers email over web_form over manual", async () => {
    const registry = new PlatformAdapterRegistry();
    registry.register(stubAdapter("manual", true));
    registry.register(stubAdapter("web_form", true));
    registry.register(stubAdapter("email", true));

    const selected = await registry.selectBestAdapter(job, profile, match);
    expect(selected?.id).toBe("email");
  });

  it("falls through to web_form when email is unsupported (manual never shadows web_form)", async () => {
    const registry = new PlatformAdapterRegistry();
    registry.register(stubAdapter("manual", true));
    registry.register(stubAdapter("web_form", true));
    registry.register(stubAdapter("email", false));

    const selected = await registry.selectBestAdapter(job, profile, match);
    expect(selected?.id).toBe("web_form");
  });

  it("skips email when allowEmail is false (auto_email_enabled/limite diário)", async () => {
    const registry = new PlatformAdapterRegistry();
    registry.register(stubAdapter("manual", true));
    registry.register(stubAdapter("web_form", true));
    registry.register(stubAdapter("email", true));

    const selected = await registry.selectBestAdapter(job, profile, match, { allowEmail: false });
    expect(selected?.id).toBe("web_form");
  });

  it("falls back to manual only when email and web_form are unsupported", async () => {
    const registry = new PlatformAdapterRegistry();
    registry.register(stubAdapter("manual", true));
    registry.register(stubAdapter("web_form", false));
    registry.register(stubAdapter("email", false));

    const selected = await registry.selectBestAdapter(job, profile, match);
    expect(selected?.id).toBe("manual");
  });
});
