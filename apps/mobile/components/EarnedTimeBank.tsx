import { useKidPreview } from "../lib/kidPreview";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button, Text, useTheme } from "react-native-paper";
import { createRefreshQueue, approvalTraceLabel, grantTraceLines, grantTraces, canCancelTimeGrant, deliveryWindowLabel, errorMessage, formatTime12, householdDateTime, householdDateTimeInput, timeBankEventLabel, timeBankOccupiedMinutes, timeBankTotals, timeBankWarningLevel, timeBankWarningTitle, timeDeliveryOutcome, type DeliveryBatchItem, type DeliveryBatchResult } from "@paydirt/shared";
import { TimeBankWarning } from "./TimeBankWarning";
import { client } from "../lib/client";
import { useRealtimeResume } from "../lib/useRealtimeResume";

type Bank = Awaited<ReturnType<typeof client.getTimeBank>>;
type Pending = { minutes: number; key: string; allowQueue: boolean };

/** Same accounting and history in both kid layouts and parent summary/detail. */
export function EarnedTimeBank({ childId, kidControl = false, detail = true }: {
  childId: string; kidControl?: boolean; detail?: boolean;
}) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(false);
  const [traceId, setTraceId] = useState("");
  const [historyLimit, setHistoryLimit] = useState(5);
  const [deliveryLimit, setDeliveryLimit] = useState(5);
  const readOnly = !!useKidPreview();
  const [bank, setBank] = useState<Bank | null>(null);
  const [deliveryWindow, setDeliveryWindow] = useState<Awaited<ReturnType<typeof client.getDeliveryWindow>> | null>(null);
  const [minutes, setMinutes] = useState(15);
  const [temporaryMinutes, setTemporaryMinutes] = useState(30);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [batch, setBatch] = useState<DeliveryBatchResult[]>([]);
  const failed = batch.filter((item) => item.error);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [ready, setReady] = useState(!kidControl);
  const running = useRef(false);
  const storageKey = `paydirt-time-redemption:${childId}`;
  const reload = useMemo(() => createRefreshQueue(async () => {
    try { setBank(await client.getTimeBank(childId, !kidControl)); } catch (e) { setError(errorMessage(e)); }
    // Display-only; a failure here must not block the bank.
    try { setDeliveryWindow(await client.getDeliveryWindow(childId)); } catch { setDeliveryWindow(null); }
  }), [childId, kidControl]);
  // The enclosing screen rebuilds SSE; this independent detail catches up too.
  useRealtimeResume(reload, false);
  useEffect(() => {
    void reload();
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void client.subscribeToKidUpdates(childId, () => { void reload(); }).then((stop) => {
      if (active) unsubscribe = stop; else stop();
    }).catch((e) => setError(errorMessage(e)));
    return () => { active = false; unsubscribe?.(); };
  }, [childId, reload]);
  useEffect(() => {
    if (!kidControl || readOnly) return;
    void AsyncStorage.getItem(storageKey).then((raw) => {
      if (raw) setPending(JSON.parse(raw) as Pending);
      setReady(true);
    }).catch((e) => setError(errorMessage(e)));
  }, [kidControl, storageKey, readOnly]);
  async function confirmQueue(window: Awaited<ReturnType<typeof client.getDeliveryWindow>>) {
    const next = window.nextAt ? householdDateTime(window.nextAt) : "";
    const time = window.nextAt ? formatTime12(householdDateTimeInput(window.nextAt).slice(11)) : "";
    return new Promise<boolean>((resolve) => Alert.alert(
      "Screen time is closed",
      next ? `The next delivery window opens ${next}. Queue now or keep the minutes in your bank.` : "No delivery window is scheduled. Queued minutes will wait until a delivery window opens.",
      [{ text: "Keep in my bank", style: "cancel", onPress: () => resolve(false) },
       { text: time ? `Queue for ${time}` : "Queue without a scheduled time", onPress: () => resolve(true) }],
      { cancelable: true, onDismiss: () => resolve(false) },
    ));
  }
  async function redeem() {
    if (readOnly) return;
    if (running.current || !ready) return;
    running.current = true; setBusy(true); setError(""); setNotice("");
    let request = pending || { minutes: selected, key: `${Date.now()}-${Math.random().toString(36).slice(2)}`, allowQueue: false };
    async function submit(attempt: Pending) {
      await AsyncStorage.setItem(storageKey, JSON.stringify(attempt));
      setPending(attempt);
      return client.redeemSavedTime(attempt.minutes, attempt.key, attempt.allowQueue);
    }
    try {
      if (!pending) {
        const window = await client.getDeliveryWindow(childId);
        if (!window.open) {
          if (!await confirmQueue(window)) return;
          request = { ...request, allowQueue: true };
        }
      }
      let result;
      try { result = await submit(request); }
      catch (e) {
        const failure = e as { response?: { data?: { allow_queue?: { code?: string } } } };
        if (request.allowQueue || failure.response?.data?.allow_queue?.code !== "queue_required") throw e;
        await AsyncStorage.removeItem(storageKey);
        setPending(null);
        const window = await client.getDeliveryWindow(childId);
        if (!window.open && !await confirmQueue(window)) return;
        result = await submit({ ...request, allowQueue: !window.open });
      }
      const { id } = result;
      await AsyncStorage.removeItem(storageKey);
      setPending(null);
      const fresh = await client.getTimeBank(childId);
      setBank(fresh);
      const grant = fresh.grants.find((g) => g.redemption === id);
      setNotice(grant
        ? `${request.minutes} minutes: ${timeDeliveryOutcome(grant).title}. ${grant.grant_error || timeDeliveryOutcome(grant).detail}`
        : `${request.minutes} minutes requested. Your remaining saved time stays in your bank.`);
    } catch (e) {
      // A validation/auth rejection happens before the transaction commits.
      // Keep uncertain network results, but let a rejected request be corrected.
      if ([400, 401, 403].includes((e as { status?: number }).status || 0)) {
        await AsyncStorage.removeItem(storageKey);
        setPending(null);
      }
      setError(errorMessage(e));
    }
    finally { running.current = false; setBusy(false); }
  }
  const waiting = bank?.grants.filter((g) => g.grant_status === "queued" && !g.grant_window_override) ?? [];
  const queuedCount = bank?.grants.filter((g) => g.grant_status === "queued").length ?? 0;
  async function submitBatch(items: DeliveryBatchItem[], retry: boolean) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const results = await client.deliverTimeGrantBatch(items);
      setBatch((previous) => retry
        ? previous.map((item) => results.find((result) => result.id === item.id) ?? item)
        : results);
      void reload();
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  async function updateTemporaryWindow(duration: number) {
    if (running.current) return;
    running.current = true;
    setBusy(true); setError("");
    try { await client.setTemporaryDeliveryWindow(childId, duration); await reload(); }
    catch (e) { setError(errorMessage(e)); }
    finally { running.current = false; setBusy(false); }
  }
  function deliverAll(items: DeliveryBatchItem[], retry = false) {
    Alert.alert(retry ? "Retry failed grants" : "Deliver all queued now", `Request delivery now for ${items.length} queued grant(s)? Your regular schedule and Family Link restrictions still apply.`, [
      { text: "Cancel", style: "cancel" },
      { text: retry ? "Retry" : "Deliver all", onPress: () => { void submitBatch(items, retry); } },
    ]);
  }
  useEffect(() => {
    if (!deliveryWindow?.temporaryUntil) return;
    const delay = Date.parse(deliveryWindow.temporaryUntil) - Date.now();
    if (delay <= 0) return;
    const timer = setTimeout(() => void reload(), delay + 100);
    return () => clearTimeout(timer);
  }, [deliveryWindow?.temporaryUntil, reload]);
  const traces = useMemo(() => bank ? grantTraces(bank.ledger, bank.grants) : [], [bank]);
  const totals = bank ? timeBankTotals(bank.ledger, bank.grants, bank.purchases) : null;
  const maximum = Math.min(60, Math.floor((totals?.available || 0) / 15) * 15);
  const selected = pending?.minutes ?? Math.min(minutes, maximum || 15);
  const summary = totals ? `Banked time: ${totals.available} min` : error ? "Banked time unavailable" : "Loading banked time…";
  const warning = bank ? timeBankWarningLevel(timeBankOccupiedMinutes(bank.ledger), bank.limit) : 0;
  const capStatus = bank && warning !== 0 ? (
    <Text variant="labelLarge" style={{ textAlign: "center", color: warning === 100 ? colors.error : colors.tertiary }}>
      {timeBankWarningTitle(warning, bank.limit)}
    </Text>
  ) : null;
  if (!kidControl && !detail) return <View><Text>{summary}</Text>{capStatus}</View>;
  return <View style={{ gap: 10 }}>
    {!kidControl && <Button accessibilityLabel={expanded ? "Hide bank details" : "Show bank details"} icon={expanded ? "chevron-up" : "chevron-down"} onPress={() => setExpanded(!expanded)}>{summary}</Button>}
    {!kidControl && capStatus}
    {(kidControl || expanded) && <>
    <Text variant="titleMedium" accessibilityRole="header">Saved earned time</Text>
    {!!deliveryWindow && <Text accessibilityLabel="Delivery window">{deliveryWindowLabel(deliveryWindow, queuedCount)}</Text>}
    {!kidControl && <View style={{ gap: 6 }}>
      {deliveryWindow?.temporaryUntil ? <>
        <Text variant="bodySmall">Delivery already underway may finish after the window ends.</Text>
        <Button disabled={busy} onPress={() => void updateTemporaryWindow(0)}>End temporary window</Button>
      </> : <>
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {[15, 30, 60, 120].map((duration) => <Button key={duration} compact mode={temporaryMinutes === duration ? "contained-tonal" : "text"} disabled={busy} onPress={() => setTemporaryMinutes(duration)}>{duration} min</Button>)}
        </View>
        <Text variant="bodySmall">Eligible queued grants start delivery when you open the window.</Text>
        <Button mode="outlined" disabled={busy} onPress={() => void updateTemporaryWindow(temporaryMinutes)}>{`Allow delivery for ${temporaryMinutes} minutes`}</Button>
      </>}
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
    </View>}
    {!kidControl && waiting.length > 0 && failed.length === 0 && <Button mode="outlined" disabled={busy} loading={busy} onPress={() => deliverAll(waiting)}>Deliver all queued now</Button>}
    {!kidControl && batch.length > 0 && <View accessibilityLabel="Batch delivery results" accessibilityLiveRegion="polite">
      {batch.map((item) => <Text key={item.id}>{item.minutes} min · {householdDateTime(item.created)} · {item.error ? `Failed: ${item.error}` : "Override accepted"}</Text>)}
      {failed.length > 0 && <Button disabled={busy} onPress={() => deliverAll(failed, true)}>Retry failed grants ({failed.length})</Button>}
      {failed.length > 0 && <Button disabled={busy} onPress={() => setBatch([])}>Dismiss batch results</Button>}
    </View>}
    {totals && !kidControl ? <View style={{ gap: 4 }} accessibilityLabel="Earned time totals">
      <Text>{totals.available} min saved</Text>
      <Text>{totals.reserved} min reserved for review</Text>
      <Text>{totals.requested} min requested</Text>
      <Text>{totals.queued} min queued</Text>
    </View> : !kidControl ? <Text>Loading saved time…</Text> : null}
    {kidControl && <>
      <Text variant="headlineSmall">{totals ? `${totals.available} min saved` : "Loading saved time…"}</Text>
      {capStatus}
      {bank && !readOnly && <TimeBankWarning
        key={`${childId}:${bank.limit}`}
        storageKey={`paydirt-time-bank-warning:${childId}:${bank.limit}`}
        level={warning}
        limit={bank.limit}
      />}
      <Text>Choose how much to use. The rest stays saved.</Text>
      <Text>15-minute steps · Up to 1 hour at a time · No Grit charge</Text>
      <Text variant="titleSmall">Time to use</Text>
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
        <Button accessibilityLabel="Use 15 fewer minutes" disabled={busy || !!pending || selected <= 15} onPress={() => setMinutes(selected - 15)}>−15</Button>
        <Text>{selected} min</Text>
        <Button accessibilityLabel="Use 15 more minutes" disabled={busy || !!pending || selected + 15 > maximum} onPress={() => setMinutes(selected + 15)}>+15</Button>
      </View>
      <Button mode="contained" loading={busy} disabled={readOnly || busy || !ready || (!pending && selected > maximum)} onPress={() => { void redeem(); }}>
        {pending ? `Retry Use ${selected} minutes` : `Use ${selected} minutes`}
      </Button>
      {!!error && <Text accessibilityRole="alert" style={{ color: "#b3261e" }}>{error}</Text>}
      {!!notice && <Text accessibilityRole="alert">{notice}</Text>}
      {totals && totals.available < 15 && <Text>Save at least 15 minutes to use time.</Text>}
      {pending && <Text>A request is saved on this device. Retry to confirm its result before starting another.</Text>}
      {bank?.grants.filter(canCancelTimeGrant).map((grant) => <Button key={grant.id} disabled={readOnly || busy} onPress={async () => {
        if (readOnly) return;
        setBusy(true);
        try { await client.cancelSavedTime(grant.redemption!); await reload(); }
        catch (e) { setError(errorMessage(e)); } finally { setBusy(false); }
      }}>Return {grant.minutes} undelivered minutes to savings</Button>)}
    </>}
    {bank && bank.grants.length > 0 && <View style={{ gap: 8 }} accessibilityLabel="Time delivery results">
      <Text variant="titleSmall" accessibilityRole="header">Time delivery</Text>
      {bank.grants.slice(0, deliveryLimit).map((grant) => {
        const outcome = timeDeliveryOutcome(grant);
        const trace = traces.find((item) => item.grant.id === grant.id)!;
        return <View key={grant.id} style={{ gap: 2 }}>
          <Text>{grant.minutes} minutes requested · {outcome.title}</Text>
          <Text>{outcome.detail}</Text>
          <Text>{householdDateTime(grant.created)}</Text>
          {!kidControl && <Button accessibilityState={{ expanded: traceId === grant.id }} onPress={() => setTraceId(traceId === grant.id ? "" : grant.id)}>Delivery trace</Button>}
          {!kidControl && traceId === grant.id && grantTraceLines(trace).map((line, index) => <Text key={index}>{line}</Text>)}
        </View>;
      })}
      {bank.grants.length > deliveryLimit && <Button onPress={() => setDeliveryLimit(deliveryLimit + 10)}>Show more time deliveries</Button>}
    </View>}
    {kidControl && detail && <Button onPress={() => setExpanded(!expanded)}>{expanded ? "Hide time details" : "Show time details"}</Button>}
    {kidControl && expanded && totals && <View style={{ gap: 4 }}>
      <Text>{totals.reserved} min reserved for review</Text>
      <Text>{totals.requested} min requested</Text>
      <Text>{totals.queued} min queued</Text>
    </View>}
    {!kidControl && !!error && <Text accessibilityRole="alert">{error}</Text>}
    {detail && (!kidControl || expanded) && bank && bank.ledger.length > 0 && <>
      <Text variant="titleSmall">Earned-time history</Text>
      {bank.ledger.slice(0, historyLimit).map((row) => <View key={row.id}>
        <Text>{!kidControl && row.kind === "earn" ? approvalTraceLabel(row) : `${householdDateTime(row.created)} · ${timeBankEventLabel(row.kind)} · ${row.minutes} min`}</Text>
        {!!row.reason && <Text variant="bodySmall">{row.reason}</Text>}
        {!!row.capped_minutes && <Text variant="bodySmall">{row.capped_minutes} min could not be saved because of the bank limit.</Text>}
        {!kidControl && row.kind === "earn" && traces.filter((trace) => trace.sources.some(({ source }) => source.id === row.id)).map((trace) => {
          const key = `${row.id}:${trace.grant.id}`;
          return <View key={key}>
            <Button accessibilityState={{ expanded: traceId === key }} onPress={() => setTraceId(traceId === key ? "" : key)}>{householdDateTime(trace.grant.created)} · {timeDeliveryOutcome(trace.grant).title}</Button>
            {traceId === key && grantTraceLines(trace).map((line, index) => <Text key={index}>{line}</Text>)}
          </View>;
        })}
      </View>)}
      {bank.ledger.length > historyLimit && <Button onPress={() => setHistoryLimit(historyLimit + 10)}>Show more earned-time history</Button>}
    </>}
    </>}
  </View>;
}
