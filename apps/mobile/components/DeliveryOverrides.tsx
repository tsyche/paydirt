import { useState } from "react";
import { changedWindows, DELIVERY_DAYS, deliveryDayDescription, type Household, type User } from "@paydirt/shared";
import { Text } from "react-native-paper";
import { client } from "../lib/client";
import { DeliverySchedule } from "./DeliverySchedule";
import { SettingsSection } from "./SettingsSection";

export function DeliveryOverrides({ kid, household, onSaved }: { kid: User; household: Household | null; onSaved: () => Promise<void> }) {
  const stored = () => ({ grant_weekday_window: kid.grant_weekday_window ?? "", grant_weekend_window: kid.grant_weekend_window ?? "", grant_day_windows: kid.grant_day_windows ?? "" });
  // `before` is what the editor opened with, so Save writes only what changed.
  const [before, setBefore] = useState(stored);
  const [draft, setDraft] = useState(stored);
  const lines = [1, 2, 3, 4, 5, 6, 0].map((day) => `${DELIVERY_DAYS[day]}: ${deliveryDayDescription(day, stored(), household ?? {})}`);
  return (
    <SettingsSection
      kidName={kid.display_name}
      title="Delivery hours"
      name="delivery hours"
      summary={lines.map((line) => <Text key={line}>{line}</Text>)}
      dirty={Object.keys(changedWindows(before, draft)).length > 0}
      onOpen={() => { setBefore(stored()); setDraft(stored()); }}
      onSave={async () => {
        const changes = changedWindows(before, draft);
        if (Object.keys(changes).length) await client.pb.collection("users").update(kid.id, changes);
        await onSaved();
      }}
    >
      <DeliverySchedule kid household={household ?? undefined} value={draft} onChange={setDraft} />
    </SettingsSection>
  );
}
