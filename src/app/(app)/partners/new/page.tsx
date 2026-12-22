import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import { requireTeam } from "@/lib/access";
import { ButtonLink, TopBar } from "@/components/ui";
import { NewPartnerForm } from "@/components/accounts";

export const metadata: Metadata = { title: "Add partner" };

export default async function NewPartnerPage() {
  await requireTeam();
  return (
    <>
      <TopBar
        before={
          <ButtonLink href="/clients" variant="ghost" icon aria-label="Back to clients">
            <ArrowLeft size={15} />
          </ButtonLink>
        }
        title="Add partner"
        sub="A white-label partner: they bring us clients and give the final approval on their ads"
      />
      <div className="content">
        <div className="settings">
          <div className="s-sec border-b-0">
            <div>
              <h3>Partner</h3>
              <p>They sign in with Google and only see their own clients: they comment and approve. Add their clients next.</p>
            </div>
            <NewPartnerForm />
          </div>
        </div>
      </div>
    </>
  );
}
