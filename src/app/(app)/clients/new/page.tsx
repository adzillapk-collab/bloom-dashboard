import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { requireTeam } from "@/lib/access";
import { getPartners } from "@/lib/queries";
import { ButtonLink, TopBar } from "@/components/ui";
import { ClientForm } from "@/components/client-form";

export const metadata: Metadata = { title: "Add client" };

export default async function NewClientPage({ searchParams }: { searchParams: Promise<{ partner?: string }> }) {
  await requireTeam();
  const partnerId = Number((await searchParams).partner) || undefined;
  return (
    <>
      <TopBar
        before={
          <ButtonLink href="/clients" variant="ghost" icon aria-label="Back to clients">
            <ArrowLeft size={15} />
          </ButtonLink>
        }
        title="Add client"
      />
      <div className="content">
        <ClientForm partners={await getPartners()} partnerId={partnerId} />
      </div>
    </>
  );
}
