import type { Client, Status } from "@/db/schema";

/** What a client card shows: who they are, and what they're waiting for. */
export type ClientSummary = {
  id: number;
  name: string;
  businessName: string;
  partnerId: number | null;
  ads: number;
  campaigns: number;
  review: number;
  changes: number;
  ready: number;
};

/** From how many ads each client has per stage, and their campaigns. */
export function summarizeClients(clients: Client[], stages: { clientId: number; status: Status; n: number }[], campaigns: { clientId: number }[]): ClientSummary[] {
  const ads = new Map<number, Partial<Record<Status, number>>>();
  for (const s of stages) ads.set(s.clientId, { ...ads.get(s.clientId), [s.status]: s.n });
  const perClient = new Map<number, number>();
  for (const p of campaigns) perClient.set(p.clientId, (perClient.get(p.clientId) ?? 0) + 1);
  return clients.map((c) => {
    const mine = ads.get(c.id) ?? {};
    return {
      id: c.id,
      name: c.name,
      businessName: c.businessName,
      partnerId: c.partnerId,
      ads: Object.values(mine).reduce((a, n) => a + n, 0),
      campaigns: perClient.get(c.id) ?? 0,
      review: mine.review ?? 0,
      changes: mine.revisions ?? 0,
      ready: mine.approved ?? 0,
    };
  });
}

/** Clients with something to do, the most waiting first. */
export function needingAttention(list: ClientSummary[]) {
  return list
    .filter((c) => c.review + c.changes + c.ready > 0)
    .sort((a, b) => b.review - a.review || b.changes - a.changes || b.ready - a.ready || a.name.localeCompare(b.name));
}
