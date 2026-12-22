"use client";

import { useActionState, useState } from "react";
import type { Status } from "@/db/schema";
import { Check, Copy, Ellipsis, ExternalLink, Trash2 } from "lucide-react";
import { approveCreative, approveForClient, deleteCreative, markLive, submitForReview } from "@/app/actions";
import { ActionButton, Menu, MenuAction, MenuCopy, MenuLine, MenuLink, Modal, SubmitButton, useActionFeedback } from "./client";
import { Button, Field, Input } from "./ui";

type Props = {
  creativeId: number;
  status: Status;
  latestNumber: number;
  latestIsDraft: boolean;
  canEdit: boolean;
  /** This ad is this person's to approve. */
  isReviewer: boolean;
  /** The admin may also approve in a partner's place. */
  approveFor?: string;
  /** Set for the admin: they can record the client's yes when it came by phone or WhatsApp. */
  clientName?: string;
  canLaunch: boolean;
};

/** What this person can do about the ad right now. Nothing else. */
export function CreativeActions(props: Props) {
  const { creativeId, status, latestNumber: n } = props;
  const [liveOpen, setLiveOpen] = useState(false);
  const approve = () => approveCreative(creativeId);
  const editing = status === "brief" || status === "editing" || status === "revisions";

  return (
    <div className="acts">
      {editing && props.canEdit && props.latestIsDraft && (
        <ActionButton variant="primary" action={() => submitForReview(creativeId)} success={`V${n} sent for review`}>
          Send V{n} for review
        </ActionButton>
      )}
      {status === "review" && props.isReviewer && (
        <>
          <Button
            onClick={() => {
              const box = document.getElementById("comment-body");
              box?.scrollIntoView({ block: "center", behavior: "smooth" });
              box?.focus({ preventScroll: true });
            }}
          >
            Request changes
          </Button>
          <ActionButton variant="primary" action={approve} success="Approved. It's ready to launch.">
            <Check size={16} /> Approve
          </ActionButton>
        </>
      )}
      {status === "review" && !props.isReviewer && props.approveFor && (
        <ActionButton confirm={`Approve in ${props.approveFor}'s place?`} action={approve} success="Approved. It's ready to launch.">
          Approve for {props.approveFor}
        </ActionButton>
      )}
      {status === "client_review" && props.clientName && (
        <ActionButton confirm={`Did ${props.clientName} say yes?`} title="When they told you on WhatsApp or a call" action={() => approveForClient(creativeId)} success="Approved. It's ready to launch.">
          Approve for {props.clientName}
        </ActionButton>
      )}
      {status === "approved" && props.canLaunch && (
        <Button variant="primary" onClick={() => setLiveOpen(true)}>
          Mark as live
        </Button>
      )}
      <Modal open={liveOpen} onClose={() => setLiveOpen(false)}>
        <MarkLiveForm creativeId={creativeId} onDone={() => setLiveOpen(false)} />
      </Modal>
    </div>
  );
}

export function AdMenu({ creativeId, name, driveUrl, canDelete }: { creativeId: number; name: string; driveUrl?: string; canDelete: boolean }) {
  if (!driveUrl && !canDelete) return null;
  return (
    <Menu trigger={<Ellipsis size={18} />} label="More" className="btn icon ghost">
      {driveUrl && (
        <MenuLink icon={<ExternalLink size={17} />} href={driveUrl}>
          Open in Drive
        </MenuLink>
      )}
      {canDelete && (
        <>
          <MenuCopy icon={<Copy size={17} />} text={name} hint={name} done="Ad name copied">
            Copy ad name
          </MenuCopy>
          <MenuLine />
          <MenuAction danger icon={<Trash2 size={17} />} confirm="Delete this ad and its notes?" action={() => deleteCreative(creativeId)}>
            Delete ad
          </MenuAction>
        </>
      )}
    </Menu>
  );
}

function MarkLiveForm({ creativeId, onDone }: { creativeId: number; onDone: () => void }) {
  const [state, action] = useActionState(markLive.bind(null, creativeId), undefined);
  const error = useActionFeedback(state, "Marked as live", onDone);
  return (
    <form action={action}>
      <div className="modal-body">
        <h3>Mark as live</h3>
        <p>Once it&apos;s published in Ads Manager under its ad name.</p>
        <Field label="Where is it running? (optional)" htmlFor="ml-adset">
          <Input id="ml-adset" name="adSetNote" autoFocus placeholder="Roofing · Austin 25mi · Broad" />
        </Field>
        {error && <div className="err mt-2">{error}</div>}
      </div>
      <div className="dw-foot">
        <Button onClick={onDone}>Cancel</Button>
        <SubmitButton pendingText="Saving…">Mark as live</SubmitButton>
      </div>
    </form>
  );
}
