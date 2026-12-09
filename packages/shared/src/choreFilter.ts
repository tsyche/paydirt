// Case-insensitive name search for the parent chore lists (web + mobile).
// Shared so both platforms behave identically and the matching rule has
// one unit-tested home.
export function filterChoresByName<T extends { name: string }>(chores: T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return chores;
  return chores.filter((c) => c.name.toLowerCase().includes(q));
}
