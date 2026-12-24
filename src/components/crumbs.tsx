import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { folderParts, folderPath } from "@/lib/folders";

/** Client › campaign › folder, each one click away. */
export function Crumbs({ client, campaign, folder = "", last }: { client: { id: number; name: string }; campaign?: { id: number; name: string } | null; /** Path inside the campaign. */ folder?: string; last?: ReactNode }) {
  return (
    <span className="crumbs">
      <Link href={`/clients/${client.id}`}>{client.name}</Link>
      {campaign && (
        <>
          <i aria-hidden>›</i>
          <Link href={`/campaigns/${campaign.id}`}>{campaign.name}</Link>
        </>
      )}
      {campaign &&
        folderParts(folder).map((name, i, all) => (
          <Fragment key={i}>
            <i aria-hidden>›</i>
            <Link href={`/campaigns/${campaign.id}?folder=${encodeURIComponent(folderPath(...all.slice(0, i + 1)))}`}>{name}</Link>
          </Fragment>
        ))}
      {last && (
        <>
          <i aria-hidden>›</i>
          <span>{last}</span>
        </>
      )}
    </span>
  );
}
