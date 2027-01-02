import { afterEach, describe, expect, it, vi } from "vitest";
import PocketBase from "pocketbase";
import { PaydirtClient } from "./client";

afterEach(() => vi.unstubAllGlobals());

// PocketBase stores "2026-11-04 08:00:00.000Z" and compares as text, so a bound
// written with "T" drops rows early on the first day and admits extra ones on the last.
describe("range queries", () => {
  it.each(["listTransactionsInRange", "listApprovedInRange", "listSpendRequestsInRange"] as const)(
    "%s sends household midnights in PocketBase's timestamp format",
    async (method) => {
      const fetch = vi.fn(async (_url: string | URL | Request) =>
        new Response(JSON.stringify({ page: 1, perPage: 1000, totalItems: 0, totalPages: 1, items: [] }), { status: 200 }));
      vi.stubGlobal("fetch", fetch);
      await new PaydirtClient(new PocketBase("http://range.test"))[method](["kid"], "2026-10-05", "2026-11-02");
      const filter = new URL(String(fetch.mock.calls[0]?.[0])).searchParams.get("filter");
      // Household default America/Los_Angeles: UTC-7 before the 11-01 change, UTC-8 after.
      expect(filter).toContain('>= "2026-10-05 07:00:00.000Z"');
      expect(filter).toContain('< "2026-11-02 08:00:00.000Z"');
    },
  );
});
