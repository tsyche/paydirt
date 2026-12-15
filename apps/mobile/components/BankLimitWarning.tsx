import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
import { TIME_BANK_WARNING_LEVELS, type TimeBankWarningLevel } from "@paydirt/shared";

export function BankLimitWarning({ storageKey, level, title, message }: {
  storageKey: string;
  level: TimeBankWarningLevel | 0;
  title: (step: TimeBankWarningLevel) => string;
  message: (step: TimeBankWarningLevel) => string;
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
  return (
    <Portal>
      <Dialog visible dismissable={false} dismissableBackButton={false}>
        <Dialog.Title style={full ? { color: colors.error } : undefined}>{title(next)}</Dialog.Title>
        <Dialog.Content>
          <Text variant="bodyLarge">{message(next)}</Text>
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
