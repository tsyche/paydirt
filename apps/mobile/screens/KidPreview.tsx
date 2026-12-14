import type { User } from "@paydirt/shared";
import { ArchiveProvider } from "../components/ArchiveActions";
import { ConversationProvider } from "../components/ChoreConversation";
import { KidPreviewContext } from "../lib/kidPreview";
import { KidHome } from "./KidHome";
import { SimpleKidHome } from "./SimpleKidHome";

export function KidPreview({ kid, onClose }: { kid: User; onClose: () => void }) {
  const Home = kid.simplified_mode ? SimpleKidHome : KidHome;
  return <KidPreviewContext.Provider key={kid.id} value={kid.id}>
    <ArchiveProvider userId={kid.id}>
      <ConversationProvider userId={kid.id}>
        <Home user={kid} onLogout={onClose} />
      </ConversationProvider>
    </ArchiveProvider>
  </KidPreviewContext.Provider>;
}
