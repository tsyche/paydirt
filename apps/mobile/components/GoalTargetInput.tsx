import { useKidPreview } from "../lib/kidPreview";
import { View } from "react-native";
import { Button, Text } from "react-native-paper";
import { goalBadgeMinimumWarning, goalTargetLabel, previewGoalTarget, type AdjustmentUnit } from "@paydirt/shared";
import { TextInput } from "./TextInput";

export type GoalTargetDraft = { raw: string; unit: AdjustmentUnit };
export const emptyGoalTarget: GoalTargetDraft = { raw: "", unit: "grit" };

export function GoalTargetInput({ currencyName, goodsRate, value, onChange, mode = "flat", style }: {
  currencyName: string; goodsRate: number; value: GoalTargetDraft; onChange: (draft: GoalTargetDraft) => void;
  mode?: "flat" | "outlined"; style?: object;
}) {
  const readOnly = !!useKidPreview();
  const { raw, unit } = value;
  const preview = previewGoalTarget(Number(raw), unit, goodsRate);
  const label = unit === "dollars" ? "Target ($)" : `Target (${currencyName})`;
  return <View style={{ gap: 4 }}>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <TextInput
        dense={mode === "flat"} mode={mode === "outlined" ? "outlined" : undefined}
        label={mode === "outlined" ? label : undefined}
        accessibilityLabel={label}
        placeholder={unit === "dollars" ? "Cost $" : "Cost"}
        editable={!readOnly}
        value={raw} onChangeText={(next) => onChange({ raw: next, unit })}
        keyboardType={unit === "dollars" ? "decimal-pad" : "number-pad"} style={style}
      />
      <Button compact mode="outlined" disabled={readOnly || (unit === "grit" && !(goodsRate > 0))}
        accessibilityLabel={unit === "grit" ? "Enter target in dollars" : `Enter target in ${currencyName}`}
        onPress={() => onChange({ raw: "", unit: unit === "grit" ? "dollars" : "grit" })}>
        {unit === "grit" ? "$" : currencyName}
      </Button>
    </View>
    {preview && <Text variant="bodySmall" accessibilityLiveRegion="polite">
      {goalTargetLabel(preview.target, preview.target_dollars, currencyName, goodsRate)}
    </Text>}
    {preview && goalBadgeMinimumWarning(preview.target, currencyName) && <Text variant="bodySmall" accessibilityLiveRegion="polite">{goalBadgeMinimumWarning(preview.target, currencyName)}</Text>}
  </View>;
}
