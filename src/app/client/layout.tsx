import type { Metadata } from "next";
import { logout } from "@/app/actions";
import { requireViewer } from "@/lib/client-area";
import { canSeeClient } from "@/lib/access";
import { Button, EmptyState } from "@/components/ui";
import { ToastProvider } from "@/components/client";

export const metadata: Metadata = { title: { default: "Your videos", template: "%s · Bloom" }, robots: { index: false } };
export const dynamic = "force-dynamic";

/** What direct clients get instead of the tool: their own campaigns and videos. The pages draw the sidebar. */
export default async function ClientLayout({ children }: { children: React.ReactNode }) {
  const { me, preview } = await requireViewer();
  const open = preview || (!!me.clientId && (await canSeeClient(me, me.clientId)));
  return (
    <ToastProvider>
      {open ? (
        children
      ) : (
        <div className="auth">
          <EmptyState
            title="Nothing to show here right now"
            actions={
              <form action={logout}>
                <Button type="submit">Sign out</Button>
              </form>
            }
          >
            Message us if you were expecting videos.
          </EmptyState>
        </div>
      )}
    </ToastProvider>
  );
}
