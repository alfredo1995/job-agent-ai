import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  acquireLock,
  releaseLock,
  withLock,
  LOCK_TTL_MS,
} from "./agent-lock";

type ResolveValue = { data: unknown[] | null; error: { message: string } | null };

let resolveValue: ResolveValue = { data: [], error: null };

const mockChain = {
  select: vi.fn(),
  eq: vi.fn(),
  is: vi.fn(),
  insert: vi.fn(),
  update: vi.fn(),
  maybeSingle: vi.fn(),
  single: vi.fn(),
  then: vi.fn((resolve: (value: unknown) => void) => resolve(resolveValue)),
};

mockChain.select.mockReturnThis();
mockChain.eq.mockReturnThis();
mockChain.is.mockReturnThis();
mockChain.insert.mockReturnThis();
mockChain.update.mockReturnThis();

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

describe("AgentLock", () => {
  it("should acquire a lock when none exists", async () => {
    mockChain.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    resolveValue = { data: [], error: null };

    const result = await acquireLock(mockSupabase, "user-123");

    expect(result.acquired).toBe(true);
    expect(result.lockId).toBeDefined();
    expect(result.error).toBeNull();
  });

  it("should NOT acquire a lock when one is active and not expired", async () => {
    const future = new Date(Date.now() + 1000 * 60).toISOString();
    mockChain.maybeSingle.mockResolvedValueOnce({
      data: { id: "lock-1", expires_at: future, released_at: null },
      error: null,
    });

    const result = await acquireLock(mockSupabase, "user-123");

    expect(result.acquired).toBe(false);
    expect(result.lockId).toBeNull();
    expect(result.error).toContain("já ativo");
  });

  it("should acquire a lock when the existing one is expired", async () => {
    const past = new Date(Date.now() - 1000 * 60).toISOString();
    mockChain.maybeSingle.mockResolvedValueOnce({
      data: { id: "lock-1", expires_at: past, released_at: null },
      error: null,
    });
    resolveValue = { data: [], error: null };

    const result = await acquireLock(mockSupabase, "user-123");

    expect(result.acquired).toBe(true);
  });

  it("should release an active lock", async () => {
    resolveValue = { data: [], error: null };

    const result = await releaseLock(mockSupabase, "lock-123");

    expect(result.success).toBe(true);
    expect(result.error).toBeNull();
  });

  it("should execute operation within lock and release it", async () => {
    mockChain.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    resolveValue = { data: [], error: null };

    const result = await withLock(mockSupabase, "user-123", "agent_cycle", async () => {
      return { success: true };
    });

    expect(result.result).toEqual({ success: true });
    expect(result.lockReleased).toBe(true);
    expect(result.error).toBeNull();
  });

  it("should release lock even when operation throws", async () => {
    mockChain.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    resolveValue = { data: [], error: null };

    const result = await withLock(mockSupabase, "user-123", "agent_cycle", async () => {
      throw new Error("Operation failed");
    });

    expect(result.result).toBeNull();
    expect(result.lockReleased).toBe(true);
    expect(result.error).toBe("Operation failed");
  });

  it("should NOT acquire lock when insert fails", async () => {
    mockChain.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
    resolveValue = { data: null, error: { message: "DB error" } };

    const result = await acquireLock(mockSupabase, "user-123");

    expect(result.acquired).toBe(false);
    expect(result.error).toBe("DB error");
  });
});

describe("LOCK_TTL_MS", () => {
  it("should be 30 minutes", () => {
    expect(LOCK_TTL_MS).toBe(30 * 60 * 1000);
  });
});
