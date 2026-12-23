import "server-only";
import type { UserRow } from "@/lib/auth";
import { resolveModelLogos } from "@/lib/logos-server";
import { parsePrefs } from "@/lib/prefs";
import { yearStats } from "@/lib/stats";
import { buildWrapped, WRAPPED_YEAR } from "@/lib/wrapped";
import { Wrapped } from "@/components/Wrapped";

/**
 * Reads one person's year and hands it to the step-through page.
 *
 * Shared by /2026 (whoever is signed in) and /2026/[handle] (anyone whose
 * profile the viewer may see), so both tell the same story from the same
 * numbers.
 */
export async function WrappedLoader({ user, own }: { user: UserRow; own: boolean }) {
  const { stats, firstEverDay, agents } = await yearStats(user.id, WRAPPED_YEAR);

  const data = buildWrapped({
    year: WRAPPED_YEAR,
    handle: user.handle,
    name: user.name?.trim() || null,
    joined: user.created_at,
    stats,
    firstEverDay,
    agents,
  });

  // Every model a step can draw: the most used, the ones big enough to be
  // "best value", and the timeline's lanes, which can reach further down.
  const logoMap = await resolveModelLogos([
    ...data.models.filter((model, index) => index < 8 || model.share >= 0.02).map((model) => model.model),
    ...data.world.lanes.map((lane) => lane.model),
  ]);
  const prefs = parsePrefs(user.prefs);

  return (
    <Wrapped
      data={data}
      own={own}
      logoMap={logoMap}
      avatar={{ style: prefs.avatar, url: user.avatarUrl }}
    />
  );
}
