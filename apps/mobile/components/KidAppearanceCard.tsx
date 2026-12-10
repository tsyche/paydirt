import { useState } from "react";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Text, useTheme } from "react-native-paper";
import { TextInput } from "./TextInput";
import { AVATAR_COLORS, featureTip, kidAccent, parseGoodsRateOverride } from "@paydirt/shared";
import type { User } from "@paydirt/shared";
import { client } from "../lib/client";
import { SettingsSection } from "./SettingsSection";

/** Parent edits a kid's emoji, accent colour, and bucks-per-dollar override. */
export function KidAppearanceCard({ kid, onSaved }: { kid: User; onSaved: () => void }) {
  const theme = useTheme();
  const stored = () => ({
    emoji: kid.avatar_emoji ?? "",
    color: kidAccent(kid.color, AVATAR_COLORS[0]),
    rate: kid.goods_rate ? String(kid.goods_rate) : "",
  });
  const [before, setBefore] = useState(stored);
  const [draft, setDraft] = useState(stored);
  const now = stored();

  return (
    <SettingsSection
      kidName={kid.display_name}
      title="Avatar & rate"
      name="avatar & rate"
      summary={
        <View style={styles.rateRow}>
          <View accessibilityLabel={`Colour ${now.color}`} style={[styles.dot, { backgroundColor: now.color }]} />
          <Text>{`${now.emoji || "No emoji"} · ${now.rate ? `${now.rate} per $1` : "Household rate"}`}</Text>
        </View>
      }
      dirty={JSON.stringify(before) !== JSON.stringify(draft)}
      onOpen={() => { setBefore(stored()); setDraft(stored()); }}
      onSave={async () => {
        await client.pb.collection("users").update(kid.id, {
          avatar_emoji: draft.emoji.trim(),
          color: draft.color,
          goods_rate: parseGoodsRateOverride(draft.rate),
        });
        onSaved();
      }}
    >
      <TextInput dense label="Emoji (e.g. 🦊) — tap the picture on the kid screen to use a photo" value={draft.emoji} onChangeText={(emoji) => setDraft((d) => ({ ...d, emoji }))} />
      <View style={styles.swatches}>
        {AVATAR_COLORS.map((c) => (
          <TouchableOpacity
            key={c}
            accessibilityRole="button"
            accessibilityLabel={`Colour ${c}`}
            onPress={() => setDraft((d) => ({ ...d, color: c }))}
            style={[styles.swatch, { backgroundColor: c, borderColor: draft.color === c ? theme.colors.onSurface : "transparent" }]}
          />
        ))}
      </View>
      <TextInput dense label="Goods rate (per $1)" value={draft.rate} onChangeText={(rate) => setDraft((d) => ({ ...d, rate }))} keyboardType="numeric" />
      <Text variant="bodySmall">{featureTip("goods_rate_kid")}</Text>
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  swatches: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  swatch: { width: 32, height: 32, borderRadius: 16, borderWidth: 3 },
  rateRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  dot: { width: 16, height: 16, borderRadius: 8 },
});
