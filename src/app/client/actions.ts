"use server";

import { revalidatePath } from "next/cache";
import type { ActionState } from "@/app/actions";
import { requireViewer } from "@/lib/client-area";
import { approveAs, noteAs } from "@/lib/client-decisions";

export async function clientApprove(creativeId: number, versionId: number): Promise<ActionState> {
  const res = await approveAs(await requireViewer(), Number(creativeId), Number(versionId));
  revalidatePath("/", "layout");
  return res;
}

/** What the client wants changed. */
export async function clientNote(creativeId: number, versionId: number, text: string): Promise<ActionState> {
  const res = await noteAs(await requireViewer(), Number(creativeId), Number(versionId), text);
  revalidatePath("/", "layout");
  return res;
}
