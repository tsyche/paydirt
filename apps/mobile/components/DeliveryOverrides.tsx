import { DeliverySchedule } from "./DeliverySchedule";
import { useState } from "react";
import { changedWindows, DELIVERY_DAYS, deliveryDayDescription, errorMessage, type Household, type User } from "@paydirt/shared";
import { Button, Text } from "react-native-paper";
import { client } from "../lib/client";
export function DeliveryOverrides({ kid, household, onSaved }: { kid: User; household: Household | null; onSaved: () => Promise<void> }) {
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
      await onSaved();
      setBefore(null);
      setMessage("Delivery windows saved.");
    } catch (e) { setMessage(errorMessage(e)); }
    finally { setBusy(false); }
  }
  if (!before) return <>
    <Text variant="titleSmall">{kid.display_name}'s delivery times</Text>
    {lines.map((line) => <Text key={line}>{line}</Text>)}
    {!!message && <Text>{message}</Text>}
    <Button mode="outlined" onPress={edit}>Edit delivery windows</Button>
  </>;
  return <>
    <Text variant="titleSmall">Editing {kid.display_name}'s delivery windows</Text>
    <Button disabled={busy} onPress={save}>Save delivery windows</Button>
    <Button disabled={busy} onPress={() => { setBefore(null); setMessage(""); }}>Cancel</Button>
    {!!message && <Text>{message}</Text>}
    <DeliverySchedule kid household={household ?? undefined} value={draft} onChange={setDraft} />
  </>;
}
