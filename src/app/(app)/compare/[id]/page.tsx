import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCreativeDetail, getCreativeTitle } from "@/lib/queries";
import { canSeeClient, currentCanSee } from "@/lib/access";
import { requireMember } from "@/lib/session";
import { isTeamRole, statusesFor } from "@/lib/format";
import { ButtonLink, TopBar } from "@/components/ui";
import { ActiveClient } from "@/components/active-client";
import { AdCard } from "@/components/ad-card";
import { Crumbs } from "@/components/crumbs";

type Params = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const c = await getCreativeTitle(Number((await params).id) || 0);
  return { title: c && (await currentCanSee(c.clientId)) ? `Variations of ${c.title}` : "Not found" };
}

/** The original and its variations next to each other, each with what's different about it. */
export default async function ComparePage({ params }: Params) {
  const me = await requireMember();
  const id = Number((await params).id);
  const detail = id ? await getCreativeDetail(id) : null;
  if (!detail || !(await canSeeClient(me, detail.creative.clientId))) notFound();
  // One address per family.
  if (detail.creative.parentId) redirect(`/compare/${detail.creative.parentId}`);
  const c = detail.creative;
  const team = isTeamRole(me.role);
  const allowed = statusesFor(me.role);
  const family = [...detail.family].sort((a, b) => a.variantLetter.length - b.variantLetter.length || a.variantLetter.localeCompare(b.variantLetter));
  const n = family.length - 1;

  return (
    <>
      <ActiveClient id={c.clientId} />
      <TopBar
        before={
          <ButtonLink href={`/creatives/${c.id}`} variant="ghost" icon aria-label="Back to the ad" title="Back to the ad">
            <ArrowLeft size={18} />
          </ButtonLink>
        }
        title={c.title}
        sub={<Crumbs client={c.client} campaign={c.project} last={n === 0 ? "No variations yet" : `Original and ${n} variation${n === 1 ? "" : "s"}`} />}
      />
      <div className="content wide">
        <div className="posts compare">
          {family.map((f) => (
            <AdCard
              key={f.id}
              ad={{
                id: f.id,
                title: f.parentId ? f.variantNote || f.title : "Original",
                status: f.status,
                versionCount: f.versionCount,
                latestFileId: f.latestFileId,
                openComments: f.openComments,
                winner: team && f.winner,
                letter: f.variantLetter || "A",
                meta: f.code,
              }}
              allowed={allowed}
            />
          ))}
        </div>
      </div>
    </>
  );
}
