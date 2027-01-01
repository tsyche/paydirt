/**
 * How one kid shows in a chore's "Assign to kids" control, on web and mobile.
 * - open: holds an unfinished occurrence, so the control is locked
 * - adding: picked for another occurrence, on top of a standing or at-limit one
 * - at-limit: already has the most occurrences this limit window allows
 * - standing: holds this recurring chore, with nothing open right now
 * - none: not assigned (a first pick is only a tick)
 */
export type AssignState = "open" | "adding" | "at-limit" | "standing" | "none";

interface KidIds {
  has(id: string): boolean;
}

export interface AssignSources {
  open?: KidIds;
  standing?: KidIds;
  atLimit?: KidIds;
  picked?: KidIds;
}

export function assignState(kidId: string, from: AssignSources): { state: AssignState; ticked: boolean } {
  const has = (ids?: KidIds) => ids?.has(kidId) ?? false;
  const open = has(from.open);
  const standing = has(from.standing);
  const atLimit = has(from.atLimit);
  const picked = has(from.picked);
  const ticked = open || standing || picked;

  if (open) return { state: "open", ticked };
  if (picked && (standing || atLimit)) return { state: "adding", ticked };
  if (atLimit) return { state: "at-limit", ticked };
  if (standing) return { state: "standing", ticked };
  return { state: "none", ticked };
}

/** Question both apps ask before taking a kid off a recurring chore. */
export function takeOffQuestion(kidName: string, choreName: string): string {
  return `Take ${kidName} off "${choreName}"? It stops repeating for them, and an unfinished one is removed. ` +
    "Work they already submitted still waits for your approval.";
}
