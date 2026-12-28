"use client";

import { useEffect, useState } from "react";
import { errorMessage, TIME_ASK_DENIALS, type TimeAsk, type TimeAskDenial, type TimeOfferSuggestion, type User } from "@paydirt/shared";
import { client } from "../lib/client";

type Editor = { mode: "offer" | "deny"; ask: TimeAsk } | { mode: "nudge" };

export function TimeAsks({ asks, kids, nudgesEnabled, onChanged }: {
  asks: TimeAsk[];
  kids: User[];
  nudgesEnabled?: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const [editor, setEditor] = useState<Editor | null>(null);
  const [nudgeKid, setNudgeKid] = useState("");
  const [suggestions, setSuggestions] = useState<TimeOfferSuggestion[]>([]);
  const [chore, setChore] = useState("");
  const [minutes, setMinutes] = useState("");
  const [reason, setReason] = useState<TimeAskDenial | "">("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const child = editor?.mode === "offer" ? editor.ask.child : editor?.mode === "nudge" ? nudgeKid : "";
  const kidName = (id: string) => kids.find((kid) => kid.id === id)?.display_name ?? "Kid";
  const open = (next: Editor | null) => {
    setSuggestions([]);
    setChore("");
    setMinutes("");
    setReason("");
    setError("");
    setNudgeKid("");
    setEditor(next);
  };

  useEffect(() => {
    if (!child) return;
    let canceled = false;
    void client.getTimeOfferSuggestions(child)
      .then((items) => { if (!canceled) setSuggestions(items); })
      .catch((issue) => { if (!canceled) setError(errorMessage(issue)); })
      .finally(() => { if (!canceled) setLoading(false); });
    return () => { canceled = true; };
  }, [child, editor]);

  const send = async () => {
    if (!editor) return;
    setBusy(true);
    setError("");
    try {
      if (editor.mode === "deny" && reason) await client.denyTimeAsk(editor.ask.id, reason);
      if (editor.mode === "offer") await client.offerTimeChore(editor.ask.id, chore, Number(minutes));
      if (editor.mode === "nudge") await client.nudgeTimeChore(child, chore, Number(minutes));
      open(null);
      await onChanged();
    } catch (issue) {
      setError(errorMessage(issue));
      if ((issue as { status?: number }).status === 409) void onChanged();
    } finally { setBusy(false); }
  };

  const validMinutes = Number(minutes) >= 5 && Number(minutes) <= 120 && Number(minutes) % 5 === 0;
  const form = editor && <form className="card stack" onSubmit={(event) => { event.preventDefault(); void send(); }}>
    <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
      <strong>{editor.mode === "nudge" ? "Send a bonus chore nudge" : `Reply to ${kidName(editor.ask.child)}`}</strong>
      <div className="inline">
        <button type="button" disabled={busy} onClick={() => open(null)}>Cancel</button>
        <button type="submit" className="primary" disabled={busy || (editor.mode === "deny" ? !reason : !chore || !validMinutes)}>
          {editor.mode === "deny" ? "Decline request" : editor.mode === "nudge" ? "Send nudge" : "Send offer"}
        </button>
      </div>
    </div>
    {editor.mode === "nudge" && <label>Kid <select value={nudgeKid} disabled={busy} onChange={(event) => {
      setNudgeKid(event.target.value);
      setLoading(!!event.target.value);
      setError("");
      setSuggestions([]);
      setChore("");
      setMinutes("");
    }}><option value="">Choose a kid</option>{kids.map((kid) => <option key={kid.id} value={kid.id}>{kid.display_name}</option>)}</select></label>}
    {editor.mode === "deny" ? <label>Reason <select value={reason} disabled={busy} onChange={(event) => setReason(event.target.value as TimeAskDenial | "")}>
      <option value="">Choose a reason</option>{TIME_ASK_DENIALS.map((choice) => <option key={choice}>{choice}</option>)}
    </select></label> : child && <>
      <label>Chore <select aria-label="Chore" value={chore} disabled={loading || busy} onChange={(event) => {
        const picked = suggestions.find((item) => item.id === event.target.value);
        setChore(picked?.id ?? "");
        setMinutes(picked ? String(picked.minutes) : "");
      }}>
        <option value="">{loading ? "Loading chores…" : "Choose a chore"}</option>
        {suggestions.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
      {!loading && !error && suggestions.length === 0 && <p className="muted">No eligible chores for this kid.</p>}
      <label>Bonus minutes <input type="number" min={5} max={120} step={5} value={minutes} disabled={busy} onChange={(event) => setMinutes(event.target.value)} /></label>
      <p className="muted">The bonus adds to the chore’s regular reward and goes into saved time after approval.</p>
    </>}
    {error && <p className="error" role="alert">{error}</p>}
  </form>;

  return <section aria-label="Time asks" className="stack">
    <h2>Time asks</h2>
    {asks.length === 0 && <p className="muted">No time requests waiting.</p>}
    {asks.map((ask) => <div key={ask.id} className="card stack">
      <strong>{kidName(ask.child)} asked for more time</strong>
      {ask.note && <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{ask.note}</p>}
      <div className="inline">
        <button type="button" disabled={busy || (editor?.mode === "offer" && editor.ask.id === ask.id)} onClick={() => { open({ mode: "offer", ask }); setLoading(true); }}>Offer chore</button>
        <button type="button" disabled={busy || (editor?.mode === "deny" && editor.ask.id === ask.id)} onClick={() => open({ mode: "deny", ask })}>Decline</button>
      </div>
      {editor?.mode !== "nudge" && editor?.ask.id === ask.id && form}
    </div>)}
    {nudgesEnabled && kids.length > 0 && <div><button type="button" disabled={busy || editor?.mode === "nudge"} onClick={() => open({ mode: "nudge" })}>Send bonus chore nudge</button></div>}
    {editor?.mode === "nudge" && form}
    {editor && editor.mode !== "nudge" && !asks.some((ask) => ask.id === editor.ask.id) && <p role="status">This time request already has an answer.</p>}
  </section>;
}
