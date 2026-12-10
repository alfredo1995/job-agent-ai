import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  recordEvidence,
  getEvidenceByApplication,
  getEvidenceByUser,
  countSubmissionsByUserToday,
  countApplicationAttemptsToday,
  countEmailsByUserToday,
} from "./evidence-tracker";

type ResolveValue = { data: unknown | null; error: { message: string } | null; count?: number };

let resolveValue: ResolveValue = { data: [], error: null };

const mockChain = {
  select: vi.fn(),
  eq: vi.fn(),
  insert: vi.fn(),
  order: vi.fn(),
  limit: vi.fn(),
  gte: vi.fn(),
  lt: vi.fn(),
  maybeSingle: vi.fn(),
  single: vi.fn(),
  then: vi.fn((resolve: (value: unknown) => void) => resolve(resolveValue)),
};

mockChain.select.mockReturnThis();
mockChain.eq.mockReturnThis();
mockChain.insert.mockReturnThis();
mockChain.order.mockReturnThis();
mockChain.limit.mockReturnThis();
mockChain.gte.mockReturnThis();
mockChain.lt.mockReturnThis();

const mockSupabase = {
  from: vi.fn().mockReturnValue(mockChain),
} as unknown as SupabaseClient;

beforeEach(() => {
  vi.clearAllMocks();
  resolveValue = { data: [], error: null };
  mockChain.then.mockImplementation((resolve: (value: unknown) => void) => resolve(resolveValue));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("EvidenceTracker", () => {
  it("should record evidence successfully", async () => {
    const mockEvidence = {
      id: "ev-1",
      application_id: "app-1",
      user_id: "user-123",
      platform: "manual",
      job_url: "https://example.com/job/1",
      submitted_at: "2026-12-08T10:00:00Z",
      submission_method: "manual_action_required",
      external_application_id: null,
      confirmation_type: "manual",
      confirmation_evidence: { message: "test" },
      result: "manual_action_required",
      failure_reason: null,
      created_at: "2026-12-08T10:00:00Z",
    };
    resolveValue = { data: mockEvidence, error: null };
    mockChain.single.mockResolvedValueOnce({ data: mockEvidence, error: null });

    const result = await recordEvidence(mockSupabase, {
      applicationId: "app-1",
      userId: "user-123",
      platform: "manual",
      jobUrl: "https://example.com/job/1",
      submissionMethod: "manual_action_required",
      externalApplicationId: null,
      confirmationType: "manual",
      confirmationEvidence: { message: "test" },
      result: "manual_action_required",
    });

    expect(result.evidence).toBeDefined();
    expect(result.evidence!.result).toBe("manual_action_required");
    expect(result.error).toBeNull();
  });

  it("should return error when insert fails", async () => {
    mockChain.single.mockResolvedValueOnce({ data: null, error: { message: "DB error" } });

    const result = await recordEvidence(mockSupabase, {
      applicationId: "app-1",
      userId: "user-123",
      platform: "manual",
      jobUrl: "https://example.com/job/1",
      submissionMethod: "manual",
      externalApplicationId: null,
      confirmationType: "manual",
      confirmationEvidence: {},
      result: "failed",
      failureReason: "DB error",
    });

    expect(result.evidence).toBeNull();
    expect(result.error).toBe("DB error");
  });

  it("should get evidence by application", async () => {
    const mockEvidence = [
      { id: "ev-1", application_id: "app-1", user_id: "user-123", result: "submitted" },
    ];
    resolveValue = { data: mockEvidence, error: null };

    const result = await getEvidenceByApplication(mockSupabase, "app-1", "user-123");

    expect(result.evidence).toHaveLength(1);
    expect(result.error).toBeNull();
  });

  it("should count submissions by user today", async () => {
    resolveValue = { data: [], error: null, count: 3 };

    const result = await countSubmissionsByUserToday(mockSupabase, "user-123");

    expect(result.count).toBe(3);
    expect(result.error).toBeNull();
  });

  it("should count emails by user today", async () => {
    resolveValue = { data: [], error: null, count: 2 };

    const result = await countEmailsByUserToday(mockSupabase, "user-123");

    expect(result.count).toBe(2);
    expect(result.error).toBeNull();
  });

  it("should count automatic application attempts today (daily cycle limit)", async () => {
    resolveValue = { data: [], error: null, count: 4 };

    const result = await countApplicationAttemptsToday(mockSupabase, "user-123");
    expect(result.count).toBe(4);
    expect(result.error).toBeNull();
    expect(mockSupabase.from).toHaveBeenCalledWith("application_records");
  });
});
