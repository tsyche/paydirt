import { Button, Chip, Icon, useTheme } from "react-native-paper";
import { assignState, type AssignState, type User } from "@paydirt/shared";

/** Status colors for the kid-chip icons and their key (always green / yellow). */
export const OK_GREEN = "#2e7d32";
export const WARN_YELLOW = "#f9a825";

const SPOKEN: Record<AssignState, string> = {
  open: ", assigned",
  adding: ", adding another",
  "at-limit": ", done, at the limit. Tap to add another",
  standing: ", assigned. Tap to add another",
  none: "",
};

/** One chip per kid plus the Assign button, for one chore in the parent's list. */
export function AssignKids({ kids, open, standing, atLimit, picked, busy, onToggle, onAssign, onTakeOff }: {
  kids: Pick<User, "id" | "display_name">[];
  open: Set<string>;
  standing: Set<string>;
  atLimit: Map<string, number>;
  picked: Set<string>;
  busy: boolean;
  onToggle: (kidId: string) => void;
  onAssign: () => void;
  /** Offered on every kid who holds this recurring chore. */
  onTakeOff: (kidId: string) => void;
}) {
  const theme = useTheme();
  const icons: Partial<Record<AssignState, { source: string; color: string }>> = {
    open: { source: "check-circle", color: OK_GREEN },
    adding: { source: "plus-circle", color: theme.colors.primary },
    "at-limit": { source: "alert-circle", color: WARN_YELLOW },
    standing: { source: "check-circle", color: OK_GREEN },
  };
  const picks = kids.filter((kid) => picked.has(kid.id) && !open.has(kid.id)).length;

  return (
    <>
      {kids.map((kid) => {
        const { state, ticked } = assignState(kid.id, { open, standing, atLimit, picked });
        const icon = icons[state];
        const removable = standing.has(kid.id);
        return (
          <Chip
            key={kid.id}
            compact
            selected={ticked}
            // A disabled chip also disables its ×, so an open kid who can be taken off only loses the tap.
            disabled={busy || (state === "open" && !removable)}
            onPress={state === "open" ? undefined : () => onToggle(kid.id)}
            onClose={removable ? () => onTakeOff(kid.id) : undefined}
            closeIconAccessibilityLabel={`Take ${kid.display_name} off this chore`}
            accessibilityLabel={`${kid.display_name}${SPOKEN[state]}`}
            icon={icon && (({ size }: { size: number }) => <Icon source={icon.source} size={size} color={icon.color} />)}
          >
            {state === "adding" ? `${kid.display_name} · adding another` : kid.display_name}
          </Chip>
        );
      })}
      <Button mode="contained-tonal" compact disabled={busy || picks === 0} onPress={onAssign} style={{ borderRadius: 12 }}>
        {picks > 0 ? `Assign (${picks})` : "Assign"}
      </Button>
    </>
  );
}
