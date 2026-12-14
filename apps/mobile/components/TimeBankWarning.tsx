import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
import { TIME_BANK_WARNING_LEVELS, timeBankLimitLabel, timeBankWarningTitle, type TimeBankWarningLevel } from "@paydirt/shared";

export function TimeBankWarning({ storageKey, level, limit }: {
  storageKey: string;
  level: TimeBankWarningLevel | 0;
  limit: number;
}) {
  const { colors } = useTheme();
  const [acknowledged, setAcknowledged] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(storageKey).then((value) => {
      if (active) setAcknowledged(Number(value) || 0);
    }).catch(() => { if (active) setAcknowledged(0); });
    return () => { active = false; };
  }, [storageKey]);

  useEffect(() => {
    if (acknowledged === null || acknowledged <= level) return;
    setAcknowledged(level);
    void AsyncStorage.setItem(storageKey, String(level)).catch(() => {});
  }, [acknowledged, level, storageKey]);

  const next = acknowledged === null ? undefined : TIME_BANK_WARNING_LEVELS.find((step) => step > acknowledged && step <= level);
  if (!next) return null;
  const full = next === 100;
  const cap = timeBankLimitLabel(limit);
  return (
    <Portal>
      <Dialog visible dismissable={false} dismissableBackButton={false}>
        <Dialog.Title style={full ? { color: colors.error } : undefined}>{timeBankWarningTitle(next, limit)}</Dialog.Title>
        <Dialog.Content>
          <Text variant="bodyLarge">{full
            ? `Your time bank has reached its limit of ${cap}. You can’t bank any more time until you use some.`
            : `Your time bank holds up to ${cap}, including time waiting for delivery. Use some saved time to make room.`}</Text>
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={() => {
            setAcknowledged(next);
            void AsyncStorage.setItem(storageKey, String(next)).catch(() => {});
          }}>I understand</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}
