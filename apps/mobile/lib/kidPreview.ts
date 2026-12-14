import { createContext, useContext } from "react";

// Only the preview subtree has a subject. The client stays authenticated as the parent.
export const KidPreviewContext = createContext<string | undefined>(undefined);
export const useKidPreview = () => useContext(KidPreviewContext);
