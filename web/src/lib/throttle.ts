import "server-only";

/**
 * How often one caller may do something that is costly or guessable.
 *
 * Counted in this server process's memory. A deployment running several
 * processes allows each its own count, so this slows a script down rather than
 * stopping a determined one; a firewall rule in front does that part.
 */

const attempts = new Map<string, number[]>();
const MAX_KEYS = 10_000;

/** Record an attempt. False when `limit` of them already fall inside `windowMs`. */
export function allow(key: string, limit: number, windowMs: number, now = Date.now()): boolean {
  const recent = (attempts.get(key) ?? []).filter((at) => now - at < windowMs);
  const allowed = recent.length < limit;
  if (allowed) recent.push(now);
  // Re-added at the end, so the oldest keys are the ones dropped.
  attempts.delete(key);
  attempts.set(key, recent);
  if (attempts.size > MAX_KEYS) attempts.delete(attempts.keys().next().value!);
  return allowed;
}

/** Forget the attempts, once one has succeeded. */
export function clearAttempts(key: string): void {
  attempts.delete(key);
}

/** The caller's address, as the platform's proxy reports it. */
export function callerAddress(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}
