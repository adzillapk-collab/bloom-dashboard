import { ButtonLink, EmptyState } from "@/components/ui";

export default function NotFound() {
  return (
    <div className="content">
      <EmptyState title="This page doesn't exist" actions={<ButtonLink href="/">Go home</ButtonLink>}>
        It may have been deleted, or the link is wrong.
      </EmptyState>
    </div>
  );
}
