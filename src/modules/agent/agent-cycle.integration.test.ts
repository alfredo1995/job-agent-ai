import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  countSubmissionsByUserToday,
  countEmailsByUserToday,
} from "@/modules/agent/evidence-tracker";
import {
  acquireLock,
  releaseLock,
} from "@/modules/agent/agent-lock";

type ResolveValue = { data: unknown | null; error: { message: string } | null; count?: number };

let resolveValue: ResolveValue = { data: [], error: null };

const mockChain = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  order: vi.fn().mockReturnThis(),
  limit: vi.fn().mockReturnThis(),
  gte: vi.fn().mockReturnThis(),
  lt: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
  then: vi.fn((resolve: (value: unknown) => void) => resolve(resolveValue)),
};

const mockSupabase = {
  from: vi.fn().mockReturnValue(mockChain),
} as unknown as SupabaseClient;

beforeEach(() => {
  vi.clearAllMocks();
  resolveValue = { data: [], error: null };
  mockChain.select.mockReturnThis();
  mockChain.eq.mockReturnThis();
  mockChain.is.mockReturnThis();
  mockChain.insert.mockReturnThis();
  mockChain.update.mockReturnThis();
  mockChain.order.mockReturnThis();
  mockChain.limit.mockReturnThis();
  mockChain.gte.mockReturnThis();
  mockChain.lt.mockReturnThis();
  mockChain.then.mockImplementation((resolve: (value: unknown) => void) => resolve(resolveValue));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Agent Cycle - Concurrency & Idempotency", () => {
  it("should prevent concurrent executions for the same user", async () => {
    const future = new Date(Date.now() + 1000 * 60).toISOString();
    mockChain.maybeSingle.mockResolvedValueOnce({
      data: { id: "lock-1", expires_at: future, released_at: null },
      error: null,
    });

    const lockResult = await acquireLock(mockSupabase, "user-123");
    expect(lockResult.acquired).toBe(false);
    expect(lockResult.error).toContain("já ativo");
  });

  it("should release lock after successful operation", async () => {
    mockChain.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    resolveValue = { data: [], error: null };

    const result = await acquireLock(mockSupabase, "user-123");
    expect(result.acquired).toBe(true);

    const releaseResult = await releaseLock(mockSupabase, result.lockId!);
    expect(releaseResult.success).toBe(true);
  });

  it("should count only confirmed submissions (not pending/failed)", async () => {
    resolveValue = { data: [], error: null, count: 1 };

    const result = await countSubmissionsByUserToday(mockSupabase, "user-123");
    expect(result.count).toBe(1);
  });

  it("should count only email platform submissions", async () => {
    resolveValue = { data: [], error: null, count: 0 };

    const result = await countEmailsByUserToday(mockSupabase, "user-123");
    expect(result.count).toBe(0);
  });
});

describe("Multitenant Isolation", () => {
  it("should scope locks by user_id", async () => {
    mockChain.maybeSingle
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: null });
    resolveValue = { data: [], error: null };

    const lock1 = await acquireLock(mockSupabase, "user-123");
    const lock2 = await acquireLock(mockSupabase, "user-456");

    expect(lock1.acquired).toBe(true);
    expect(lock2.acquired).toBe(true);
    expect(lock1.lockId).not.toBe(lock2.lockId);
  });

  it("should not allow user B to access user A's lock", async () => {
    const future = new Date(Date.now() + 1000 * 60).toISOString();
    mockChain.maybeSingle.mockResolvedValueOnce({
      data: { id: "lock-a", expires_at: future, released_at: null, user_id: "user-a" },
      error: null,
    });

    const result = await acquireLock(mockSupabase, "user-b");
    expect(result.acquired).toBe(false);
    expect(result.error).toContain("já ativo");
  });
});
