import { roundGrit } from "@paydirt/shared";
import { useEffect, useMemo, useState } from "react";
import { Modal, ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Button, Card, SegmentedButtons, Text, useTheme } from "react-native-paper";
import type { Chore, Household, User } from "@paydirt/shared";
import {
  addSummaries, costStrip, currencyDisplayName, effectiveGoodsRate, errorMessage, pctChange, periodRange, periodWeeks, screenRate,
  householdWeeklyBucks, splitSpend, summarizePeriod, toDollars, trailingWeeksRange, weeklyAverage, weeklyPotential,
} from "@paydirt/shared";
import type { PeriodKind, PeriodSummary, SpendSplit } from "@paydirt/shared";
import { client } from "../lib/client";

const usd = (n: number | null) => (n === null ? "–" : `$${n.toFixed(2)}`);

function Tile({ label, value, sub, wide = false }: { label: string; value: string; sub?: string; wide?: boolean }) {
  const theme = useTheme();
  return (
    <View style={[styles.tile, wide && styles.wide, { backgroundColor: theme.colors.surfaceVariant }]}>
      <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>{label}</Text>
      <Text variant="titleMedium" style={styles.bold}>{value}</Text>
      {sub ? <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>{sub}</Text> : null}
    </View>
  );
}

/** Parent-only: what the economy actually cost over a period, plus each kid's weekly potential. */
export function OverviewView({
  household,
  kids,
  chores,
  heldByChore,
}: {
  household: Household | null;
  kids: User[];
  chores: Chore[];
  heldByChore: Record<string, Set<string>>;
}) {
  const theme = useTheme();
  const muted = { color: theme.colors.onSurfaceVariant };
  const [kind, setKind] = useState<PeriodKind>("month");
  const [offset, setOffset] = useState(0);
  const [cur, setCur] = useState<Record<string, PeriodSummary> | null>(null);
  const [prev, setPrev] = useState<PeriodSummary | null>(null);
  const [split, setSplit] = useState<SpendSplit | null>(null);
  const [error, setError] = useState("");
  // Four-week averages by kid id. Loaded apart from the period so paging never refetches them.
  const [averages, setAverages] = useState<Record<string, number | null>>({});
  const [averageError, setAverageError] = useState("");

  const currency = currencyDisplayName(household);
  const goodsRate = household?.goods_rate ?? 0;
  const sRate = screenRate(household);
  const kidIds = useMemo(() => kids.map((k) => k.id), [kids]);
  const range = periodRange(kind, new Date(), offset);

  useEffect(() => {
    if (kidIds.length === 0) return;
    let live = true;
    const load = async (off: number) => {
      const r = periodRange(kind, new Date(), off);
      const [txns, done, reqs] = await Promise.all([
        client.listTransactionsInRange(kidIds, r.start, r.end),
        client.listApprovedInRange(kidIds, r.start, r.end),
        client.listSpendRequestsInRange(kidIds, r.start, r.end),
      ]);
      return {
        split: splitSpend(txns, reqs),
        byKid: Object.fromEntries(
          kidIds.map((id) => [
            id,
            summarizePeriod(txns.filter((t) => t.user === id), done.filter((a) => a.child === id)),
          ]),
        ),
      };
    };
    setError("");
    void Promise.all([load(offset), load(offset - 1)])
      .then(([c, p]) => {
        if (!live) return;
        setCur(c.byKid);
        setSplit(c.split);
        setPrev(addSummaries(Object.values(p.byKid)));
      })
      .catch((e) => live && setError(errorMessage(e)));
    return () => { live = false; };
  }, [kidIds, kind, offset]);

  useEffect(() => {
    if (kids.length === 0) return;
    let live = true;
    const now = new Date();
    const { start, end } = trailingWeeksRange(now);
    void client.listTransactionsInRange(kids.map((k) => k.id), start, end)
      .then((txns) => {
        if (!live) return;
        setAverages(Object.fromEntries(
          kids.map((k) => [k.id, weeklyAverage(txns.filter((t) => t.user === k.id), k.created, now)]),
        ));
        setAverageError("");
      })
      .catch((e) => {
        if (!live) return;
        setAverages({});
        setAverageError(`Four-week average: ${errorMessage(e)}`);
      });
    return () => { live = false; };
  }, [kids]);

  /** "…" until loaded, "–" without one full week. */
  const averageText = (kidId: string) => {
    if (averageError) return "unavailable";
    const value = averages[kidId];
    return value === undefined ? "…" : value === null ? "–" : String(roundGrit(value));
  };

  const total = cur ? addSummaries(Object.values(cur)) : null;
  const delta = total && prev && offset < 0 ? pctChange(total.earned, prev.earned) : null;

  const weeklyBucks = householdWeeklyBucks(
    chores,
    Object.fromEntries(
      chores.map((c) => [c.id, kids.filter((k) => heldByChore[c.id]?.has(k.id)).length]),
    ),
  );
  const strip = total ? costStrip(total.earned, weeklyBucks, periodWeeks(range), goodsRate) : null;

  return (
    <View style={styles.wrap}>
      <SegmentedButtons
        value={kind}
        onValueChange={(v) => { setKind(v as PeriodKind); setOffset(0); }}
        buttons={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "year", label: "Year" }]}
      />
      <View style={styles.nav}>
        <Button compact onPress={() => setOffset((o) => o - 1)} accessibilityLabel="Previous period">◀</Button>
        <Text variant="titleSmall">{range.label}</Text>
        <Button compact onPress={() => setOffset((o) => o + 1)} disabled={offset >= 0} accessibilityLabel="Next period">▶</Button>
      </View>
      {error ? <Text style={{ color: theme.colors.error }}>{error}</Text> : null}

      {total && strip && (
        <>
          <View style={styles.grid} testID="cost-strip">
            <Tile wide label="Paid vs. potential" value={`${roundGrit(strip.paid)} / ${roundGrit(strip.max)} ${currency}`}
              sub={`${strip.pct === null ? "no ceiling" : `${strip.pct}% of max`} · ${usd(strip.paidDollars)} of ${usd(strip.maxDollars)}`} />
            <Tile label="Screen time redeemed" value={`${roundGrit(split?.screenBucks ?? 0)} ${currency}`} sub={`${split?.screenMinutes ?? 0} min · not real money`} />
            <Tile label="Real money redeemed" value={usd(toDollars(split?.goodsBucks ?? 0, goodsRate))} sub={`${roundGrit(split?.goodsBucks ?? 0)} ${currency} on goods`} />
            <Tile label="Earned by kids" value={`${roundGrit(total.earned)} ${currency}`}
              sub={`${usd(toDollars(total.earned, goodsRate))}${delta !== null ? ` · ${delta >= 0 ? "+" : ""}${delta}% vs last ${kind}` : ""}`} />
            <Tile label="Great work kudos" value={`+${roundGrit(total.kudos)} ${currency}`}
              sub={usd(toDollars(total.kudos, goodsRate))} />
            <Tile label="Redeemed" value={`${roundGrit(total.spent)} ${currency}`} sub={usd(toDollars(total.spent, goodsRate))} />
            <Tile label="Bonus time from chores" value={`${total.bonusMinutes} min`} sub={`${total.chores} chores done`} />
            <Tile label="Parent adjustments" value={`${total.adjustments >= 0 ? "+" : ""}${roundGrit(total.adjustments)} ${currency}`} />
          </View>
          {kids.map((k) => {
            const s = cur?.[k.id];
            return (
              <Text key={k.id} variant="bodySmall" style={muted}>
                {k.display_name}: {s?.chores ?? 0} chores · {k.streak_count ?? 0}d streak · earned {roundGrit(s?.earned ?? 0)} · redeemed {roundGrit(s?.spent ?? 0)} · {s?.bonusMinutes ?? 0} bonus min
              </Text>
            );
          })}
        </>
      )}

      <Text variant="titleSmall" style={{ fontWeight: "700", marginTop: 4 }}>Weekly potential per kid</Text>
      {averageError ? <Text style={{ color: theme.colors.error }}>{averageError}</Text> : null}
      <Card>
        <Card.Content style={{ gap: 6 }}>
          {kids.map((k) => {
            const p = weeklyPotential(chores.filter((c) => heldByChore[c.id]?.has(k.id)), effectiveGoodsRate(k.goods_rate, goodsRate), sRate);
            return (
              <Text key={k.id} variant="bodyMedium">
                <Text style={styles.bold}>{k.display_name}</Text>: Avg {currency}/wk {averageText(k.id)} · Potential {currency}/wk {roundGrit(p.bucks)}
                {p.bonusMinutes ? ` + ${p.bonusMinutes} min` : ""} · {usd(p.dollars)} · ~{p.screenMinutes} screen min
                {"\n"}
                <Text variant="bodySmall" style={muted}>
                  {p.chores} recurring{p.oneOffs ? ` (+${p.oneOffs} one-off, not counted)` : ""}
                </Text>
              </Text>
            );
          })}
        </Card.Content>
      </Card>
      <Text variant="bodySmall" style={muted}>
        Potential is a ceiling: limits are advisory, one-offs are not counted, per-kid figures assume that kid wins every race (the total counts a race chore once). Screen minutes use {sRate} {currency}/min. The average covers the last four full weeks, includes one-off chores and streak bonuses, and can exceed the potential. Newer kids are averaged over their own full weeks; – means none yet.
      </Text>
    </View>
  );
}

/** Chart-icon Appbar action that opens the Overview full-screen. */
export function OverviewModalButton(props: {
  household: Household | null;
  kids: User[];
  chores: Chore[];
  heldByChore: Record<string, Set<string>>;
}) {
  const [open, setOpen] = useState(false);
  const theme = useTheme();
  return (
    <>
      <Appbar.Action icon="chart-box-outline" accessibilityLabel="Overview" onPress={() => setOpen(true)} />
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <Appbar.Header>
            <Appbar.BackAction onPress={() => setOpen(false)} accessibilityLabel="Close overview" />
            <Appbar.Content title="📊 Overview" />
          </Appbar.Header>
          <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
            <OverviewView {...props} />
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8, padding: 12, paddingBottom: 0 },
  nav: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  bold: { fontWeight: "700" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: { flexGrow: 1, flexBasis: "47%", borderRadius: 12, padding: 12, gap: 2 },
  wide: { flexBasis: "100%" },
});
