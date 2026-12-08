import type { SupabaseClient } from "@supabase/supabase-js";

export type LockType = "agent_cycle";

export interface LockResult {
  acquired: boolean;
  lockId: string | null;
  error: string | null;
  released: boolean;
}

export const LOCK_TTL_MS = 30 * 60 * 1000; // 30 minutos

export async function acquireLock(
  supabase: SupabaseClient,
  userId: string,
  lockType: LockType = "agent_cycle",
): Promise<LockResult> {
  const lockId = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + LOCK_TTL_MS).toISOString();

  // Tentativa 1: inserir o lock diretamente. O índice parcial único
  // (user_id, lock_type) WHERE released_at IS NULL garante atomicidade:
  // apenas um lock ativo por usuário/tipo pode existir.
  const { error: insertError } = await supabase
    .from("agent_locks")
    .insert({
      id: lockId,
      user_id: userId,
      lock_type: lockType,
      locked_at: new Date().toISOString(),
      expires_at: expiresAt,
      released_at: null,
    });

  if (!insertError) {
    return { acquired: true, lockId, error: null, released: false };
  }

  // Código 23505 = unique_violation: já existe um lock ativo para este usuário/tipo.
  if (insertError.code !== "23505") {
    return { acquired: false, lockId: null, error: insertError.message, released: false };
  }

  // Já existe um lock ativo. Verificar se expirou.
  const { data: existing, error: selectError } = await supabase
    .from("agent_locks")
    .select("id, expires_at")
    .eq("user_id", userId)
    .eq("lock_type", lockType)
    .is("released_at", null)
    .maybeSingle();

  if (selectError) {
    return { acquired: false, lockId: null, error: selectError.message, released: false };
  }

  if (!existing) {
    // Não encontrou lock ativo (condição de corrida entre INSERT e SELECT).
    // Tentar inserir novamente.
    const { error: retryError } = await supabase
      .from("agent_locks")
      .insert({
        id: lockId,
        user_id: userId,
        lock_type: lockType,
        locked_at: new Date().toISOString(),
        expires_at: expiresAt,
        released_at: null,
      });

    if (!retryError) {
      return { acquired: true, lockId, error: null, released: false };
    }
    if (retryError.code === "23505") {
      return { acquired: false, lockId: null, error: "Lock já ativo para este usuário.", released: false };
    }
    return { acquired: false, lockId: null, error: retryError.message, released: false };
  }

  const expiresAtExisting = new Date(existing.expires_at).getTime();
  if (Date.now() < expiresAtExisting) {
    return { acquired: false, lockId: null, error: "Lock já ativo para este usuário.", released: false };
  }

  // Lock expirado: liberar e tentar inserir novamente.
  await supabase
    .from("agent_locks")
    .update({ released_at: new Date().toISOString() })
    .eq("id", existing.id);

  const { error: retryError } = await supabase
    .from("agent_locks")
    .insert({
      id: lockId,
      user_id: userId,
      lock_type: lockType,
      locked_at: new Date().toISOString(),
      expires_at: expiresAt,
      released_at: null,
    });

  if (!retryError) {
    return { acquired: true, lockId, error: null, released: false };
  }
  if (retryError.code === "23505") {
    return { acquired: false, lockId: null, error: "Lock já ativo para este usuário.", released: false };
  }
  return { acquired: false, lockId: null, error: retryError.message, released: false };
}

export async function releaseLock(
  supabase: SupabaseClient,
  lockId: string,
): Promise<{ success: boolean; error: string | null }> {
  const { error } = await supabase
    .from("agent_locks")
    .update({ released_at: new Date().toISOString() })
    .eq("id", lockId)
    .is("released_at", null);

  if (error) {
    return { success: false, error: error.message };
  }
  return { success: true, error: null };
}

export async function withLock<T>(
  supabase: SupabaseClient,
  userId: string,
  lockType: LockType,
  operation: () => Promise<T>,
): Promise<{ result: T | null; lockReleased: boolean; error: string | null }> {
  const lock = await acquireLock(supabase, userId, lockType);
  if (!lock.acquired) {
    return { result: null, lockReleased: false, error: lock.error };
  }

  try {
    const result = await operation();
    const released = await releaseLock(supabase, lock.lockId!);
    return { result, lockReleased: released.success, error: null };
  } catch (err) {
    await releaseLock(supabase, lock.lockId!);
    return {
      result: null,
      lockReleased: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
