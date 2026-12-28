import { Text } from "react-native-paper";
import { localDateLabel, type Assignment, type Chore } from "@paydirt/shared";

/** Creation identifies the occurrence even when approval happens on another day. */
export function OccurrenceLabel({ assignment }: { assignment: Pick<Assignment, "created" | "time_offer_bonus_minutes"> & { expand?: { chore?: Pick<Chore, "type"> } } }) {
  if (assignment.time_offer_bonus_minutes || assignment.expand?.chore?.type !== "recurring") return null;
  return <Text>For {localDateLabel(assignment.created)}</Text>;
}
