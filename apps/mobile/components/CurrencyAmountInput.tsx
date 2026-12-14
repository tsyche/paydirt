import { useState } from "react";
import { View } from "react-native";
import { Button, Text, type TextInputProps } from "react-native-paper";
import { adjustmentToGrit, currencyAmountPreview } from "@paydirt/shared";
import { TextInput } from "./TextInput";

export function CurrencyAmountInput({ currency, goodsRate, label, value, onChangeText, gritDecimals, ...props }:
  Omit<TextInputProps, "label" | "value" | "onChangeText"> & {
    currency: string;
    goodsRate: number;
    label: string;
    value: string;
    onChangeText: (value: string) => void;
    gritDecimals?: number;
  }) {
  const [unit, setUnit] = useState<"grit" | "dollars">("grit");
  const [draft, setDraft] = useState<{ grit: string; dollars: string }>();
  const canUseDollars = Number.isFinite(goodsRate) && goodsRate > 0;
  const grit = Number(value.replace(",", "."));
  const dollars = draft?.grit === value && unit === "dollars"
    ? draft.dollars
    : Number.isFinite(grit) && grit !== 0 && canUseDollars ? (grit / goodsRate).toFixed(2) : "";
  const preview = currencyAmountPreview(grit, unit, goodsRate, currency);

  function editDollars(raw: string) {
    const converted = adjustmentToGrit(Number(raw.replace(",", ".")), "dollars", goodsRate);
    const canonical = raw.trim() === "" ? "" : String(
      gritDecimals === undefined || !Number.isFinite(converted) ? converted : Number(converted.toFixed(gritDecimals)),
    );
    setDraft({ grit: canonical, dollars: raw });
    onChangeText(canonical);
  }

  return <View style={{ gap: 4 }}>
    {(canUseDollars || unit === "dollars") && <Button compact disabled={props.disabled || props.editable === false} onPress={() => {
      if (unit === "dollars" && !Number.isFinite(grit)) onChangeText("");
      setUnit(unit === "dollars" ? "grit" : "dollars");
    }}>{unit === "grit" ? "Use dollars ($)" : `Use ${currency}`}</Button>}
    <TextInput {...props} label={unit === "dollars" ? `${label} in dollars ($)` : label}
      keyboardType="decimal-pad" value={unit === "dollars" ? dollars : value}
      onChangeText={unit === "dollars" ? editDollars : (raw) => onChangeText(raw.replace(",", "."))} />
    {preview && <Text variant="bodySmall" accessibilityLiveRegion="polite">{preview}</Text>}
    {unit === "dollars" && !Number.isFinite(grit) && <Text variant="bodySmall" accessibilityLiveRegion="polite">
      Enter a dollar amount with no more than two decimal places.
    </Text>}
  </View>;
}
