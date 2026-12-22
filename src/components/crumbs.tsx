import Link from "next/link";
import type { ReactNode } from "react";

/** Client › campaign, each one click away. */
export function Crumbs({ client, campaign, last }: { client: { id: number; name: string }; campaign?: { id: number; name: string } | null; last?: ReactNode }) {
  return (
    <span className="crumbs">
      <Link href={`/clients/${client.id}`}>{client.name}</Link>
      {campaign && (
        <>
          <i aria-hidden>›</i>
          <Link href={`/campaigns/${campaign.id}`}>{campaign.name}</Link>
        </>
      )}
      {last && (
        <>
          <i aria-hidden>›</i>
          <span>{last}</span>
        </>
      )}
    </span>
  );
}
