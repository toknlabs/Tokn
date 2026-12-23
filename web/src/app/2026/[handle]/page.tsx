import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WrappedLoader } from "@/components/WrappedLoader";
import { currentUser, findUserByHandle } from "@/lib/auth";
import { areFriends } from "@/lib/backend";
import { WRAPPED_YEAR } from "@/lib/wrapped";
import "../wrapped.css";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ handle: string }>;
}): Promise<Metadata> {
  const { handle } = await params;
  const name = decodeURIComponent(handle);
  return {
    title: `${name}'s ${WRAPPED_YEAR} — tokn`,
    description: `${name}'s ${WRAPPED_YEAR} in AI coding, on tokn.`,
    twitter: { card: "summary_large_image" },
  };
}

/**
 * Someone's year, at an address that can be shared. The same visibility as
 * their profile: a private account is a 404 to everyone but its owner and
 * their accepted friends, so the page never confirms the handle exists.
 */
export default async function SomeonesYear({ params }: { params: Promise<{ handle: string }> }) {
  const { handle } = await params;
  const user = await findUserByHandle(decodeURIComponent(handle));
  if (!user) notFound();

  const me = await currentUser();
  const own = me?.id === user.id;
  const friend = !own && me ? await areFriends(me.id, user.id) : false;
  if (!user.isPublic && !own && !friend) notFound();

  return <WrappedLoader user={user} own={own} />;
}
