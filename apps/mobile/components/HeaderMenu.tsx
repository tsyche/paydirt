import { useKidPreview } from "../lib/kidPreview";
import { useState, type ReactNode } from "react";
import { AppearanceDialog } from "./AppearanceDialog";
import { InboxDialog, useUnreadAlerts } from "./InboxDialog";
import { HeaderNavigation } from "./HeaderNavigation";

/** Shared header actions and dialogs for parents and both kid layouts. */
export function HeaderMenu({ userId, onLogout, onSettings, overviewAction }: { userId: string; onLogout: () => void; onSettings?: () => void; overviewAction?: ReactNode }) {
  const readOnly = !!useKidPreview();
  const [theme, setTheme] = useState(false);
  const [inbox, setInbox] = useState(false);
  const { unread, markSeen } = useUnreadAlerts(userId, inbox);
  return (
    <>
      <HeaderNavigation unread={!readOnly && unread} onInbox={() => { if (!readOnly) markSeen(); setInbox(true); }} onTheme={readOnly ? undefined : () => setTheme(true)} onLogout={readOnly ? undefined : onLogout} onSettings={onSettings} overviewAction={overviewAction} />
      {!readOnly && <AppearanceDialog visible={theme} onDismiss={() => setTheme(false)} />}
      <InboxDialog userId={userId} visible={inbox} onDismiss={() => setInbox(false)} />
    </>
  );
}
