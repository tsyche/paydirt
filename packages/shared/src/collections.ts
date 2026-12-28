// Canonical PocketBase collection names. Import these instead of hardcoding
// strings so a rename is a one-line change.

export const Collections = {
  Households: "households",
  Users: "users",
  Chores: "chores",
  ChoreMessages: "chore_messages",
  Assignments: "assignments",
  CurrencyTransactions: "currency_transactions",
  SpendRequests: "spend_requests",
  Broadcasts: "broadcasts",
  BroadcastReplies: "broadcast_replies",
  SavingsGoals: "savings_goals",
  ChoreProposals: "chore_proposals",
  ChoreTemplates: "chore_templates",
  Inbox: "inbox",
  TimeGrants: "time_grants",
  TimeAsks: "time_asks",
  TimeLedger: "time_ledger",
  TimeRedemptions: "time_redemptions",
  ShoppingItems: "shopping_items",
  Kudos: "kudos",
} as const;

export type CollectionName = (typeof Collections)[keyof typeof Collections];
