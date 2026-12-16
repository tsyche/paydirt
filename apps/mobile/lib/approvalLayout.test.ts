import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Source-text guards for ParentHome, which is too large to mount here (see ROADMAP).
// Component behavior belongs in components/*.test.tsx.
describe("mobile approval layout", () => {
  it("opens settings with a fresh household snapshot and keeps bank labels adjacent", () => {
    const parent = readFileSync(new URL("../screens/ParentHome.tsx", import.meta.url), "utf8");
    expect(parent).toContain("household && hhSettingsOpen && (");
    const settings = readFileSync(new URL("../components/HouseholdSettings.tsx", import.meta.url), "utf8");
    const bank = settings.slice(settings.indexOf('<SettingLabel label="Bank threshold'));
    expect(bank).toMatch(/^<SettingLabel[^>]+\/>\s*<CurrencyAmountInput\s+label="Bank threshold \(0 = off\)"[^>]*\bvalue=\{form.bank_threshold\}/);
  });

  it("places spend requests before manual, queued, and historical grants", () => {
    const source = readFileSync(new URL("../screens/ParentHome.tsx", import.meta.url), "utf8");
    const spend = source.indexOf("{/* Spend requests */}");
    const grants = source.indexOf('(["manual", "queued"] as const)');
    const past = source.indexOf("<PastScreenGrants");
    const recent = source.indexOf("<RecentlyApproved");
    expect(spend).toBeGreaterThan(-1);
    expect(grants).toBeGreaterThan(spend);
    expect(past).toBeGreaterThan(grants);
    expect(recent).toBeGreaterThan(past);
  });

  it("keeps approve and reject together, with partial credit on its own row", () => {
    const source = readFileSync(new URL("../screens/ParentHome.tsx", import.meta.url), "utf8");
    const actions = source.indexOf("<View style={styles.approvalActions}>");
    const primary = source.indexOf("<View style={styles.approvalPrimaryActions}>", actions);
    const partial = source.indexOf("<PartialCredit", actions);
    expect(primary).toBeGreaterThan(actions);
    expect(partial).toBeGreaterThan(primary);
  });

  it("routes proposal approval through the create form prefill instead of an alert prompt", () => {
    const source = readFileSync(new URL("../screens/ParentHome.tsx", import.meta.url), "utf8");
    expect(source).toContain("function startProposalApprove");
    expect(source).toContain("function submitReasonDialog");
    expect(source).not.toContain("confirmApproveProposal");
    expect(source).not.toContain("Alert.prompt(");
  });

  it("prompts for a reason on proposal decline and spend deny", () => {
    const source = readFileSync(new URL("../screens/ParentHome.tsx", import.meta.url), "utf8");
    expect(source).toContain("client.declineProposal(id, user.id, reason)");
    expect(source).toContain("client.denySpendRequest(id, user.id, reason)");
  });
});
