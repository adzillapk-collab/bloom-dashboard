import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronRight, Plus } from "lucide-react";
import { db } from "@/db";
import { members, toPerson } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getClients, getProjects } from "@/lib/queries";
import { requireTeam } from "@/lib/access";
import { ButtonLink, ClientMark, EmptyState, TopBar } from "@/components/ui";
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
        sub={`White-label partner`}
      >
        <ButtonLink href={`/clients/new?partner=${p.id}`} variant="primary">
          <Plus size={14} /> Add client
        </ButtonLink>
      </TopBar>
      <div className="content">
        <div className="section-title !mt-0">
          <h2>Clients</h2>
          <span>{p.name} reviews and approves their ads.</span>
        </div>
        {theirs.length === 0 ? (
          <EmptyState title={`No clients for ${p.name} yet.`}>Add the businesses {p.name} brings us.</EmptyState>
        ) : (
          <div className="list">
            {theirs.map((c) => {
              const toReview = campaigns.filter((x) => x.clientId === c.id).reduce((a, x) => a + x.counts.review, 0);
              return (
                <Link key={c.id} href={`/clients/${c.id}`} className="li">
                  <ClientMark client={c} size={40} />
                  <span className="li-main">
                    <span className="li-title">{c.name}</span>
                    <span className="li-sub">{c.businessName}</span>
                  </span>
                  <span className="li-acts">
                    {toReview > 0 && <span className="badge t-amber">{toReview} to review</span>}
                    <ChevronRight size={18} className="text-text-4" />
                  </span>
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
