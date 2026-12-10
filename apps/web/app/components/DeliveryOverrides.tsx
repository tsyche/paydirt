import { useState } from "react";
import { changedWindows, DELIVERY_DAYS, deliveryDayDescription, errorMessage, type Household, type User } from "@paydirt/shared";
import { client } from "../lib/client";
import { DeliverySchedule } from "./DeliverySchedule";
export function DeliveryOverrides({ kid, household, onSaved }: { kid: User; household: Household | null; onSaved: () => void }) {
  const stored = () => ({ grant_weekday_window: kid.grant_weekday_window ?? "", grant_weekend_window: kid.grant_weekend_window ?? "", grant_day_windows: kid.grant_day_windows ?? "" });
  // `before` is what the editor opened with; null means the read-only view.
  const [before, setBefore] = useState<ReturnType<typeof stored> | null>(null);
  const [draft, setDraft] = useState(stored);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const edit = () => { setBefore(stored()); setDraft(stored()); setMessage(""); };
  const lines = [1, 2, 3, 4, 5, 6, 0].map((day) => `${DELIVERY_DAYS[day]}: ${deliveryDayDescription(day, stored(), household ?? {})}`);
  async function save() {
    setBusy(true);
    setMessage("");
    try {
      const changes = changedWindows(before!, draft);
      if (Object.keys(changes).length) await client.pb.collection("users").update(kid.id, changes);
      onSaved();
      setBefore(null);
      setMessage("Delivery windows saved.");
    } catch (e) { setMessage(errorMessage(e)); }
    finally { setBusy(false); }
  }
  return <details><summary>Time delivery overrides</summary>
    {!before ? <>
      <ul>{lines.map((line) => <li key={line}>{line}</li>)}</ul>
      <p role="status">{message}</p>
      <button type="button" onClick={edit}>Edit delivery windows</button>
    </> : <>
      <div className="edit-header">
        <strong>Editing {kid.display_name}'s delivery windows</strong>
        <button disabled={busy} onClick={save}>Save delivery windows</button>
        <button disabled={busy} onClick={() => { setBefore(null); setMessage(""); }}>Cancel</button>
      </div>
      <p role="status">{message}</p>
      <DeliverySchedule kid household={household ?? undefined} value={draft} onChange={setDraft} />
    </>}
  </details>;
}
