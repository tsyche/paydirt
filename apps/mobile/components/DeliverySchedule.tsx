import { useState } from "react";
import { View } from "react-native";
import { Button, List, SegmentedButtons, Text } from "react-native-paper";
import { DELIVERY_DAYS, deliveryDayDescription, deliveryDays, deliveryDefaultName, setDeliveryDay, type DeliveryScheduleValue } from "@paydirt/shared";
import { TimeRangeField } from "./TimeField";

type Schedule = { grant_weekday_window: string; grant_weekend_window: string; grant_day_windows: string };
function Hours({ label, value, onChange, inherit }: { label: string; value: string; onChange: (value: string) => void; inherit: string }) {
  const mode = !value ? "default" : value === "none" || value === "all" ? value : "hours";
  return <View style={{ gap: 12, paddingVertical: 12 }}>
    <Text variant="titleSmall">{label}</Text>
    <Button mode={mode === "default" ? "contained-tonal" : "outlined"} onPress={() => onChange("")}>{inherit}</Button>
    <SegmentedButtons value={mode} onValueChange={(next) => onChange(next === "hours" ? "15:00-20:00" : next)} buttons={[
      { value: "all", label: "All day" }, { value: "hours", label: "Hours" }, { value: "none", label: "No delivery" },
    ]} />
    {mode === "none" && <Text>No queued time will be delivered.</Text>}
    {mode === "hours" && <TimeRangeField label={label} value={value} onChange={onChange} />}
  </View>;
}
export function DeliverySchedule({ value, onChange, kid = false, household }: { value: Schedule; onChange: (value: Schedule) => void; kid?: boolean; household?: DeliveryScheduleValue }) {
  const [selected, setSelected] = useState<number | null>(null);
  const days = deliveryDays(value.grant_day_windows);
  const inherited = kid ? household ?? {} : undefined;
  const changed = Object.keys(days).length;
  const [advanced, setAdvanced] = useState(false);
  return <View style={{ gap: 12 }}>
    <Text>Queued time is delivered only during these hours.</Text>
    {changed ? <View style={{ gap: 8 }}>
      <Text>Weekdays and weekends are locked because single days are set under Advanced. Change or remove those to edit here.</Text>
      <Button mode="outlined" onPress={() => onChange({ ...value, grant_day_windows: "" })}>Remove single-day changes</Button>
    </View> : <View>
      <Hours label="Weekdays" value={value.grant_weekday_window} inherit={kid ? "Use household" : "All day (default)"} onChange={(v) => onChange({ ...value, grant_weekday_window: v })} />
      <Hours label="Weekends" value={value.grant_weekend_window} inherit={kid ? "Use household" : "All day (default)"} onChange={(v) => onChange({ ...value, grant_weekend_window: v })} />
    </View>}
    <Button mode="text" icon={advanced ? "chevron-up" : "chevron-down"} onPress={() => setAdvanced(!advanced)}>{`Advanced: set single days${changed ? ` (${changed} set)` : ""}`}</Button>
    {advanced && <View>
    {[1, 2, 3, 4, 5, 6, 0].map((day) => {
      return <View key={day}>
        <List.Item title={DELIVERY_DAYS[day]} description={deliveryDayDescription(day, value, inherited)} accessibilityState={{ expanded: selected === day }} onPress={() => setSelected(selected === day ? null : day)} right={(props) => <List.Icon {...props} icon={selected === day ? "chevron-up" : "chevron-down"} />} />
        {selected === day && <Hours label={`${DELIVERY_DAYS[day]} delivery`} value={days[day] || ""} inherit={`Use ${deliveryDefaultName(day)} hours`} onChange={(v) => onChange({ ...value, grant_day_windows: setDeliveryDay(value.grant_day_windows, day, v) })} />}
      </View>;
    })}
    </View>}
  </View>;
}
