import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  acquireLock,
  releaseLock,
  withLock,
  LOCK_TTL_MS,
} from "./agent-lock";

type ThenResult = { error: { code?: string; message?: string } | null };

let thenResult: ThenResult = { error: null };

const mockChain = {
  select: vi.fn().mockReturnThis(),
  eq: vi.fn().mockReturnThis(),
  is: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(),
  update: vi.fn().mockReturnThis(),
  maybeSingle: vi.fn(),
  single: vi.fn(),
  then: vi.fn((resolve: (value: unknown) => void) => resolve(thenResult)),
};

const mockSupabase = {
  from: vi.fn().mockReturnValue(mockChain),
} as unknown as SupabaseClient;

beforeEach(() => {
  vi.clearAllMocks();
  thenResult = { error: null };
  mockChain.then.mockImplementation((resolve: (value: unknown) => void) => resolve(thenResult));
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("AgentLock", () => {
  it("should acquire a lock when none exists", async () => {
    thenResult = { error: null };

    const result = await acquireLock(mockSupabase, "user-123");

    expect(result.acquired).toBe(true);
    expect(result.lockId).toBeDefined();
    expect(result.error).toBeNull();
  });

  it("should NOT acquire a lock when one is active and not expired", async () => {
    const future = new Date(Date.now() + 1000 * 60).toISOString();
    // INSERT returns unique violation (23505), then SELECT finds active lock
    thenResult = { error: { code: "23505", message: "duplicate key" } };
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
    // INSERT → 23505, SELECT → expired lock, UPDATE → released, INSERT → success
    mockChain.then
      .mockImplementationOnce((resolve) => resolve({ error: { code: "23505", message: "duplicate" } }))
      .mockImplementationOnce((resolve) => resolve({ error: null }))
      .mockImplementationOnce((resolve) => resolve({ error: null }));
    mockChain.maybeSingle.mockResolvedValueOnce({
      data: { id: "lock-1", expires_at: past, released_at: null },
      error: null,
    });

    const result = await acquireLock(mockSupabase, "user-123");

    expect(result.acquired).toBe(true);
    expect(result.lockId).toBeDefined();
    expect(result.error).toBeNull();
  });

  it("should release an active lock", async () => {
    thenResult = { error: null };

    const result = await releaseLock(mockSupabase, "lock-123");

    expect(result.success).toBe(true);
    expect(result.error).toBeNull();
  });

  it("should execute operation within lock and release it", async () => {
    // INSERT → success, UPDATE → success
    mockChain.then
      .mockImplementationOnce((resolve) => resolve({ error: null }))
      .mockImplementationOnce((resolve) => resolve({ error: null }));

    const result = await withLock(mockSupabase, "user-123", "agent_cycle", async () => {
      return { success: true };
    });

    expect(result.result).toEqual({ success: true });
    expect(result.lockReleased).toBe(true);
    expect(result.error).toBeNull();
  });

  it("should release lock even when operation throws", async () => {
    // INSERT → success, UPDATE → success (even after throw)
    mockChain.then
      .mockImplementationOnce((resolve) => resolve({ error: null }))
      .mockImplementationOnce((resolve) => resolve({ error: null }));

    const result = await withLock(mockSupabase, "user-123", "agent_cycle", async () => {
      throw new Error("Operation failed");
    });

    expect(result.result).toBeNull();
    expect(result.lockReleased).toBe(true);
    expect(result.error).toBe("Operation failed");
  });

  it("should NOT acquire lock when insert fails with non-unique error", async () => {
    thenResult = { error: { message: "DB error" } };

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
