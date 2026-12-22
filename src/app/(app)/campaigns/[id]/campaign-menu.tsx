"use client";

import { useState } from "react";
import { Archive, Ellipsis, PenLine, Settings2, Trash2 } from "lucide-react";
import { deleteCampaign, setProjectArchived } from "@/app/actions";
import { Drawer, Menu, MenuAction, MenuButton, MenuLine } from "@/components/client";
import { useNewCreative } from "@/components/new-creative";
import { CampaignForm } from "./campaign-form";

type Props = { id: number; clientId: number; ads: number; archived: boolean; values: Parameters<typeof CampaignForm>[0]["values"] };

/** The things you do to a campaign once in a while. */
export function CampaignMenu({ id, clientId, ads, archived, values }: Props) {
  const [editing, setEditing] = useState(false);
  const planAd = useNewCreative();
  return (
    <>
      <Menu trigger={<Ellipsis size={18} />} label="More" className="btn icon ghost">
        <MenuButton icon={<PenLine size={17} />} hint="Brief an editor for a new one" onClick={() => planAd(clientId, id)}>
          Plan an ad
        </MenuButton>
        <MenuButton icon={<Settings2 size={17} />} hint="Name, brief, folders, date" onClick={() => setEditing(true)}>
          Edit campaign
        </MenuButton>
        <MenuLine />
        <MenuAction
          icon={<Archive size={17} />}
          hint={archived ? undefined : "Hide it, keep the ads"}
          success={archived ? "Campaign restored" : "Campaign archived"}
          action={setProjectArchived.bind(null, id, !archived)}
        >
          {archived ? "Restore" : "Archive"}
        </MenuAction>
        <MenuAction danger icon={<Trash2 size={17} />} confirm={ads ? `Delete it and its ${ads} ad${ads === 1 ? "" : "s"}?` : "Delete this campaign?"} action={deleteCampaign.bind(null, id)}>
          Delete
        </MenuAction>
      </Menu>
      <Drawer open={editing} onClose={() => setEditing(false)} title="Edit campaign">
        {editing && <CampaignForm id={id} values={values} onDone={() => setEditing(false)} />}
      </Drawer>
    </>
  );
}
