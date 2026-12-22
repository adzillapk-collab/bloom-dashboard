import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { db } from "@/db";
import { members, toPerson } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getClients, getProjects } from "@/lib/queries";
import { requireTeam } from "@/lib/access";
import { ButtonLink, EmptyState, Tag, TopBar } from "@/components/ui";
import { PartnerAccount } from "@/components/accounts";

type Params = { params: Promise<{ id: string }> };

export const dynamic = "force-dynamic";

async function partner(id: number) {
  const [m] = await db.select().from(members).where(eq(members.id, id));
  return m && m.role === "reviewer" ? toPerson(m) : null;
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const p = await partner(Number((await params).id) || -1);
  return { title: p ? `${p.name} · Partner` : "Partner" };
}

export default async function PartnerPage({ params }: Params) {
  await requireTeam();
  const p = await partner(Number((await params).id) || -1);
  if (!p) notFound();
  const [clientList, campaigns] = await Promise.all([getClients(), getProjects()]);
  const theirs = clientList.filter((c) => c.partnerId === p.id);

  return (
    <>
      <TopBar
        before={
          <ButtonLink href="/clients" variant="ghost" icon aria-label="Back to clients">
            <ArrowLeft size={15} />
          </ButtonLink>
        }
        title={p.name}
        sub={`White-label partner · ${theirs.length} client${theirs.length === 1 ? "" : "s"}`}
      >
        <ButtonLink href={`/clients/new?partner=${p.id}`} variant="primary">
          <Plus size={14} /> Add client for {p.name}
        </ButtonLink>
      </TopBar>
      <div className="content">
        <div className="section-title !mt-0">
          <h2>Clients</h2>
          <span>{p.name} comments on these and approves them.</span>
        </div>
        {theirs.length === 0 ? (
          <EmptyState title={`No clients for ${p.name} yet.`}>Add the businesses {p.name} brings us.</EmptyState>
        ) : (
          <div className="campaigns">
            {theirs.map((c) => {
              const mine = campaigns.filter((x) => x.clientId === c.id);
              const toReview = mine.reduce((a, x) => a + x.counts.review, 0);
              return (
                <Link key={c.id} href={`/clients/${c.id}`} className="ccard">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="ccard-title">{c.name}</div>
                      <div className="ccard-meta">{c.businessName || "–"}</div>
                    </div>
                    <Tag>{c.code}</Tag>
                  </div>
                  <div className="ccard-meta mt-3">
                    {mine.length} campaign{mine.length === 1 ? "" : "s"}
                    {toReview > 0 && <span className="text-amber"> · {toReview} to review</span>}
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        <div className="section-title">
          <h2>Sign-in</h2>
          <span>{p.name} signs in with Google and only sees these clients&apos; ads.</span>
        </div>
        <div className="panel">
          <div className="panel-body">
            <PartnerAccount partner={p} />
          </div>
        </div>
      </div>
    </>
  );
}
