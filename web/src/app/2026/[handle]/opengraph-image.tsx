import { ImageResponse } from "next/og";
import { currentUser, findUserByHandle } from "@/lib/auth";
import { areFriends } from "@/lib/backend";
import { compact, money } from "@/lib/format";
import { yearStats } from "@/lib/stats";
import { buildWrapped, PROVIDERS, WRAPPED_YEAR, type Wrapped } from "@/lib/wrapped";

/**
 * The card from the last step of /2026, as a picture: the link preview when a
 * year is shared, and the file behind its "download" button.
 *
 * It follows the profile's visibility. Anyone who may not see the year gets
 * the plain card, so the image never says more than the page would.
 *
 * Drawn in the page's own dark palette with provider colours, whatever theme
 * the viewer has on: a shared image has no theme to follow.
 */

export const dynamic = "force-dynamic";
export const alt = `a year on tokn, ${WRAPPED_YEAR}`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const C = {
  bg: "#0a0a0b",
  card: "#131314",
  line: "#232325",
  cell: "#1a1a1c",
  sub: "#8e8e93",
  dim: "#5d5d63",
  text: "#f4f4f2",
};

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;

function rgba(hex: string, alpha: number): string {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha.toFixed(2)})`;
}

export default async function Image({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const data = await visibleYear(decodeURIComponent(handle));
  return new ImageResponse(data && data.totals.days > 0 ? <Card data={data} /> : <Plain />, {
    ...size,
    // The default is `public, immutable` for a year. What this draws depends on
    // who is asking and changes with every sync, so nothing may keep a copy.
    headers: { "cache-control": "private, no-store" },
  });
}

async function visibleYear(handle: string): Promise<Wrapped | null> {
  const user = await findUserByHandle(handle);
  if (!user) return null;
  if (!user.isPublic) {
    const me = await currentUser();
    const allowed = me && (me.id === user.id || (await areFriends(me.id, user.id)));
    if (!allowed) return null;
  }
  const { stats, firstEverDay, agents } = await yearStats(user.id, WRAPPED_YEAR);
  return buildWrapped({
    year: WRAPPED_YEAR,
    handle: user.handle,
    name: user.name?.trim() || null,
    joined: user.created_at,
    stats,
    firstEverDay,
    agents,
  });
}

function Plain() {
  const mix = ["anthropic", "openai", "google", "xai"];
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 88,
        background: C.bg,
        color: C.text,
      }}
    >
      <div style={{ display: "flex", gap: 8, marginBottom: 40 }}>
        {mix.map((id, index) => (
          <div
            key={id}
            style={{ display: "flex", width: [180, 120, 80, 50][index], height: 12, borderRadius: 3, background: PROVIDERS[id]!.color }}
          />
        ))}
      </div>
      <div style={{ display: "flex", color: PROVIDERS.anthropic!.color, fontSize: 24, letterSpacing: 4 }}>
        TOKN · {WRAPPED_YEAR} WRAPPED
      </div>
      <div style={{ display: "flex", marginTop: 18, fontSize: 72, fontWeight: 700, letterSpacing: -3, lineHeight: 1.05 }}>
        Your year of AI coding, counted in tokens.
      </div>
    </div>
  );
}

function Card({ data }: { data: Wrapped }) {
  const byDay = new Map(data.calendar.map((day) => [day.day, day]));
  const max = Math.max(1, ...data.calendar.map((day) => day.tokens));
  const streak = data.longestStreak;
  const top = data.models[0];
  const tool = data.tools[0];

  const stat = (label: string, value: string) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", color: C.sub, fontSize: 20 }}>{label}</div>
      <div style={{ display: "flex", color: C.text, fontSize: 28, fontWeight: 600, letterSpacing: -0.5 }}>{value}</div>
    </div>
  );

  return (
    <div style={{ width: "100%", height: "100%", display: "flex", background: C.bg, padding: 36 }}>
      <div
        style={{
          display: "flex",
          flex: 1,
          gap: 48,
          padding: "40px 44px",
          background: C.card,
          border: `1px solid ${C.line}`,
          borderRadius: 28,
          color: C.text,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "space-between" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", fontSize: 34, fontWeight: 600, letterSpacing: -1 }}>
                {data.name ?? data.handle}
              </div>
              <div style={{ display: "flex", color: C.sub, fontSize: 22, marginTop: 4 }}>@{data.handle}</div>
            </div>
            <div style={{ display: "flex", color: PROVIDERS.anthropic!.color, fontSize: 18, letterSpacing: 3, marginTop: 8 }}>
              {data.year} WRAPPED
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: 96, fontWeight: 700, letterSpacing: -4, lineHeight: 1 }}>
              {data.totals.cost > 0 ? money(data.totals.cost, 2) : `${compact(data.totals.tokens)} tokens`}
            </div>
            <div style={{ display: "flex", color: C.sub, fontSize: 24, marginTop: 14 }}>
              {[
                data.totals.cost > 0 ? `${compact(data.totals.tokens)} tokens` : null,
                days(data.totals.days),
                data.totals.cost > 0 ? "API estimate" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
            <div style={{ display: "flex", gap: 5, height: 12, marginTop: 26 }}>
              {data.providers.map((provider) => (
                <div
                  key={provider.id}
                  style={{ display: "flex", flexGrow: Math.max(provider.share, 0.006), borderRadius: 3, background: provider.color }}
                />
              ))}
            </div>
            <div style={{ display: "flex", gap: 26, marginTop: 16 }}>
              {(data.totals.cost > 0 ? data.providers.slice(0, 4) : []).map((provider) => (
                <div key={provider.id} style={{ display: "flex", alignItems: "center", gap: 9, fontSize: 19, color: C.sub }}>
                  <div style={{ display: "flex", width: 11, height: 11, borderRadius: 6, background: provider.color }} />
                  {provider.name} {Math.round(provider.share * 100)}%
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: "flex", gap: 56 }}>
            {top ? stat("Top model", top.label) : null}
            {stat("Longest streak", days(streak?.length ?? 0))}
            {tool ? stat("Tool", tool.label.replace(/\b\w/g, (char) => char.toUpperCase()).replace(/\bCli\b/, "CLI")) : null}
          </div>

          <div style={{ display: "flex", color: C.dim, fontSize: 19 }}>
            toknhq.com/{data.year}/{data.handle}
          </div>
        </div>

        <div style={{ display: "flex", gap: 5, alignItems: "flex-start" }}>
          {MONTHS.map((month, monthIndex) => {
            const length = new Date(Date.UTC(data.year, monthIndex + 1, 0)).getUTCDate();
            return (
              <div key={monthIndex} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                <div style={{ display: "flex", color: C.dim, fontSize: 13, marginBottom: 4 }}>{month}</div>
                {Array.from({ length }, (_, dayIndex) => {
                  const day = `${data.year}-${String(monthIndex + 1).padStart(2, "0")}-${String(dayIndex + 1).padStart(2, "0")}`;
                  const point = byDay.get(day);
                  const on = point && point.tokens > 0;
                  const lead = on && point.lead >= 0 ? data.providers[point.lead] : null;
                  const inStreak = on && streak && day >= streak.start && day <= streak.end;
                  const level = on ? Math.max(0.3, Math.sqrt(point.tokens / max)) : 0;
                  return (
                    <div
                      key={day}
                      style={{
                        display: "flex",
                        width: 11,
                        height: 11,
                        borderRadius: 2,
                        background: on ? rgba(lead?.color ?? "#dcdcdc", inStreak ? 1 : level) : point ? C.cell : "transparent",
                        border: inStreak ? "1.5px solid #ffffff" : point ? "none" : `1px solid ${C.cell}`,
                      }}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
