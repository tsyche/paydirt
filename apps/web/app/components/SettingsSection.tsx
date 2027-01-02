import { useEffect, useLayoutEffect, useState, useSyncExternalStore, type ReactNode, type RefObject } from "react";
import { errorMessage } from "@paydirt/shared";

// One settings editor at a time across every kid card, so only one Save is ever on screen.
let slot: { key: string; label: string } | null = null;
let unsaved = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function setSlot(next: typeof slot) {
  slot = next;
  unsaved = false;
  listeners.forEach((listener) => listener());
}

/** Closes the open editor, asking first when it has unsaved changes. False means stay put. */
export function leaveSettingsEditor(): boolean {
  if (unsaved && !window.confirm(`Discard unsaved changes to ${slot!.label}?`)) return false;
  setSlot(null);
  return true;
}

/** Space between the app bar and the stuck tab bar; matches `.tabs` in globals.css. */
const TABS_GAP = 7;

/** Calls `onChange` now and whenever one of the elements changes size, for any reason. */
function watchSizes(elements: (HTMLElement | null)[], onChange: () => void): () => void {
  const observer = new ResizeObserver(onChange);
  elements.forEach((element) => element && observer.observe(element, { box: "border-box" }));
  onChange();
  return () => observer.disconnect();
}

/** Publishes the app bar's height as `--app-bar-height`, which the sticky tab bar sits below. */
export function useAppBarHeight(ref: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const bar = ref.current;
    if (!bar) return;
    const root = document.documentElement.style;
    const stop = watchSizes([bar], () => root.setProperty("--app-bar-height", `${bar.getBoundingClientRect().height}px`));
    return () => { stop(); root.removeProperty("--app-bar-height"); };
  }, [ref]);
}

/** Height covered by the sticky app bar and tabs, so sticky edit headers stay clickable below them. */
export function useStickyTop(): number {
  const [top, setTop] = useState(0);
  useLayoutEffect(() => {
    const bar = document.querySelector<HTMLElement>(".app-bar");
    const tabs = document.querySelector<HTMLElement>(".tabs");
    // Measured from the elements, not the tabs' computed `top`, which may not have caught up yet.
    return watchSizes([bar, tabs], () => {
      const barHeight = bar?.getBoundingClientRect().height ?? 0;
      setTop(tabs ? barHeight + TABS_GAP + tabs.getBoundingClientRect().height : barHeight);
    });
  }, []);
  return top;
}

/** A settings row showing its current value; Edit swaps it for the editor with its own Save. */
export function SettingsSection({ id, kidName, title, name, summary, dirty, onOpen, onSave, children }: {
  /** `<kid id>:<section>` */
  id: string;
  kidName: string;
  title: string;
  /** The title as it reads mid-sentence, e.g. "delivery hours". */
  name: string;
  summary: ReactNode;
  dirty: boolean;
  /** Reset the draft from the stored record. */
  onOpen: () => void;
  onSave: () => Promise<void>;
  children: ReactNode;
}) {
  const open = useSyncExternalStore(subscribe, () => slot?.key === id, () => false);
  const stickyTop = useStickyTop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!open) return;
    unsaved = dirty;
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [open, dirty]);
  useEffect(() => () => { if (slot?.key === id) setSlot(null); }, [id]);

  function edit() {
    if (!leaveSettingsEditor()) return;
    onOpen();
    setError("");
    setMessage("");
    setSlot({ key: id, label: `${kidName}'s ${name}` });
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      await onSave();
      setSlot(null);
      setMessage(`${title} saved.`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <section className="kid-section" aria-label={title}>
        <div className="settings-row-head">
          <strong>{title}</strong>
          <button type="button" className="sm" onClick={edit}>Edit {name}</button>
        </div>
        <div className="muted">{summary}</div>
        {message && <p role="status">{message}</p>}
      </section>
    );
  }
  return (
    <section className="kid-section" aria-label={title}>
      <div className="edit-header" style={{ top: stickyTop }}>
        <div className="edit-header-bar">
          <strong>Editing {kidName}'s {name}</strong>
          <span className="edit-header-actions">
            <button type="button" className="primary sm" disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : `Save ${name}`}</button>
            <button type="button" className="sm" disabled={busy} onClick={() => { leaveSettingsEditor(); }}>Cancel</button>
          </span>
        </div>
        {error && <p className="error" role="alert" style={{ margin: "6px 0 0" }}>{error}</p>}
      </div>
      {children}
    </section>
  );
}
