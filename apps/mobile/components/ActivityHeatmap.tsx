import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import { activityDayLabel, activityRange, activityWeeks, getHouseholdTimeZone, type ActivityDay } from "@paydirt/shared";
import { client } from "../lib/client";

const LEVEL_OPACITY = [0, 0.28, 0.48, 0.72, 1];

export function ActivityHeatmap({ childIds, currencyName, monthOnly = false, revision, title = "Chore activity", siblingId }: {
  childIds: readonly string[];
  currencyName: string;
  monthOnly?: boolean;
  revision?: unknown;
  title?: string;
  siblingId?: string;
}) {
  const { colors } = useTheme();
  const { start, end } = activityRange(monthOnly);
  const zone = getHouseholdTimeZone();
  const childKey = childIds.join(",");
  const scope = `${siblingId ?? childKey}:${start}:${end}:${zone}`;
  const [result, setResult] = useState<{ scope: string; days: ActivityDay[] }>();
  const [failed, setFailed] = useState("");
  const [selected, setSelected] = useState("");
  const scroll = useRef<ScrollView>(null);
  const initialScroll = useRef("");

  useEffect(() => {
    let current = true;
    const request = siblingId
      ? client.getSiblingActivityDays(siblingId, { start, end })
      : client.getActivityDays(childKey ? childKey.split(",") : [], { start, end });
    void request.then((days) => {
      if (!current) return;
      setResult({ scope, days });
      setFailed("");
    }, () => { if (current) setFailed(scope); });
    return () => { current = false; };
  }, [childKey, start, end, scope, revision, siblingId]);

  const days = result?.scope === scope && failed !== scope ? result.days : [];
  const active = days.find((day) => day.date === selected) ?? days.at(-1);
  const columns = monthOnly ? days.map((day) => [day]) : activityWeeks(days);

  return (
    <View style={styles.wrap}>
      <Text variant="titleSmall" accessibilityRole="header">
        {title} · {monthOnly ? "This month" : "Last 52 weeks"}
      </Text>
      {failed === scope && <Text accessibilityRole="alert">Could not load chore activity.</Text>}
      {failed !== scope && !active && <Text>Loading chore activity…</Text>}
      {active && (
        <>
          <ScrollView
            horizontal
            ref={scroll}
            accessibilityLabel="Activity days"
            onContentSizeChange={() => {
              if (initialScroll.current === scope) return;
              initialScroll.current = scope;
              scroll.current?.scrollToEnd({ animated: false });
            }}
          >
            {columns.map((week, weekIndex) => (
              <View key={weekIndex}>
                {week.map((day, weekday) => day ? (
                  <Pressable
                    key={day.date}
                    accessibilityRole="button"
                    accessibilityLabel={activityDayLabel(day, currencyName)}
                    accessibilityState={{ selected: day.date === active.date }}
                    style={styles.touchTarget}
                    onPress={() => setSelected(day.date)}
                  >
                    <View style={[styles.tile, { backgroundColor: colors.surfaceVariant, borderColor: colors.onSurface, borderWidth: day.date === active.date ? 2 : 0 }]}>
                      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.primary, opacity: LEVEL_OPACITY[day.intensity] }]} />
                      {monthOnly && <Text style={{ color: day.intensity >= 3 ? colors.onPrimary : colors.onSurface }}>{Number(day.date.slice(-2))}</Text>}
                    </View>
                  </Pressable>
                ) : <View key={weekday} style={styles.touchTarget} />)}
              </View>
            ))}
          </ScrollView>
          <Text accessibilityLiveRegion="polite">{activityDayLabel(active, currencyName)}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 4, marginVertical: 8 },
  touchTarget: { width: 32, height: 32, alignItems: "center", justifyContent: "center" },
  tile: { width: 26, height: 26, borderRadius: 5, overflow: "hidden", alignItems: "center", justifyContent: "center" },
});
