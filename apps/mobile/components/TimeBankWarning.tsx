import { timeBankLimitLabel, timeBankWarningTitle, type TimeBankWarningLevel } from "@paydirt/shared";
import { BankLimitWarning } from "./BankLimitWarning";

export function TimeBankWarning({ storageKey, level, limit }: {
  storageKey: string;
  level: TimeBankWarningLevel | 0;
  limit: number;
}) {
  const cap = timeBankLimitLabel(limit);
  return <BankLimitWarning storageKey={storageKey} level={level}
    title={(step) => timeBankWarningTitle(step, limit)}
    message={(step) => step === 100
      ? `Your time bank has reached its limit of ${cap}. You can’t bank any more time until you use some.`
      : `Your time bank holds up to ${cap}, including time waiting for delivery. Use some saved time to make room.`}
  />;
}
