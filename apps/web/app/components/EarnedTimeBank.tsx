"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createRefreshQueue, approvalTraceLabel, grantTraceLines, grantTraces, deliveryWindowLabel, errorMessage, householdDateTime, timeBankEventLabel, timeBankOccupiedMinutes, timeBankTotals, timeBankWarningLevel, timeBankWarningTitle, timeDeliveryOutcome, type DeliveryBatchItem, type DeliveryBatchResult } from "@paydirt/shared";
import { client } from "../lib/client";

type Bank = Awaited<ReturnType<typeof client.getTimeBank>>;

export function EarnedTimeBank({ childId }: { childId: string }) {
  const [traceId, setTraceId] = useState("");
  const [historyLimit, setHistoryLimit] = useState(5);
  const [deliveryLimit, setDeliveryLimit] = useState(5);
  const [bank, setBank] = useState<Bank | null>(null);
  const [deliveryWindow, setDeliveryWindow] = useState<Awaited<ReturnType<typeof client.getDeliveryWindow>> | null>(null);
  const [temporaryMinutes, setTemporaryMinutes] = useState(30);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const [batch, setBatch] = useState<DeliveryBatchResult[]>([]);
  const failed = batch.filter((item) => item.error);
  const [error, setError] = useState("");
  const reload = useMemo(() => createRefreshQueue(async () => {
    try { setBank(await client.getTimeBank(childId, true)); setError(""); }
    catch (e) { setError(errorMessage(e)); }
    // Display-only; a failure here must not block the bank.
    try { setDeliveryWindow(await client.getDeliveryWindow(childId)); } catch { setDeliveryWindow(null); }
  }), [childId]);
  useEffect(() => {
    void reload();
    const catchUp = () => { if (document.visibilityState === "visible") void reload(); };
    document.addEventListener("visibilitychange", catchUp);
    window.addEventListener("online", catchUp);
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void client.subscribeToKidUpdates(childId, () => { void reload(); }).then((stop) => {
      if (active) unsubscribe = stop; else stop();
    }).catch((e) => setError(errorMessage(e)));
    return () => {
      active = false; unsubscribe?.();
      document.removeEventListener("visibilitychange", catchUp);
      window.removeEventListener("online", catchUp);
    };
  }, [childId, reload]);
  useEffect(() => {
    if (!deliveryWindow?.temporaryUntil) return;
    const delay = Date.parse(deliveryWindow.temporaryUntil) - Date.now();
    if (delay <= 0) return;
    const timer = setTimeout(() => void reload(), delay + 100);
    return () => clearTimeout(timer);
  }, [deliveryWindow?.temporaryUntil, reload]);
  const traces = useMemo(() => bank ? grantTraces(bank.ledger, bank.grants) : [], [bank]);
  const totals = bank && timeBankTotals(bank.ledger, bank.grants, bank.purchases);
  const warning = bank ? timeBankWarningLevel(timeBankOccupiedMinutes(bank.ledger), bank.limit) : 0;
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
    if (window.confirm(`Request delivery now for ${items.length} queued grant(s)? Your regular schedule and Family Link restrictions still apply.`)) {
      void submitBatch(items, retry);
    }
  }
  return <section aria-label="Saved earned time">
    <details>
      <summary>
        {totals ? `Banked time: ${totals.available} min` : error ? "Banked time unavailable" : "Loading banked time…"}
      </summary>
      {deliveryWindow && <p aria-label="Delivery window">{deliveryWindowLabel(deliveryWindow, queuedCount)}</p>}
      {deliveryWindow?.temporaryUntil ? <div className="inline">
        <button className="sm" disabled={busy} onClick={() => void updateTemporaryWindow(0)}>End temporary window</button>
        <span className="muted">Delivery already underway may finish after the window ends.</span>
      </div> : <div className="inline">
        <label>Temporary delivery window <select value={temporaryMinutes} onChange={(e) => setTemporaryMinutes(Number(e.target.value))} disabled={busy}>
          {[15, 30, 60, 120].map((duration) => <option key={duration} value={duration}>{duration} min</option>)}
        </select></label>
        <p className="muted">Eligible queued grants start delivery when you open the window.</p>
        <button className="sm" disabled={busy} onClick={() => void updateTemporaryWindow(temporaryMinutes)}>{`Allow delivery for ${temporaryMinutes} minutes`}</button>
      </div>}
      {waiting.length > 0 && failed.length === 0 && <button className="sm" disabled={busy} onClick={() => deliverAll(waiting)}>{busy ? "Queueing delivery…" : "Deliver all queued now"}</button>}
      {batch.length > 0 && <section aria-label="Batch delivery results" aria-live="polite">
        {batch.map((item) => <p key={item.id}>{item.minutes} min · {householdDateTime(item.created)} · {item.error ? `Failed: ${item.error}` : "Override accepted"}</p>)}
        {failed.length > 0 && <button disabled={busy} onClick={() => deliverAll(failed, true)}>Retry failed grants ({failed.length})</button>}
        {failed.length > 0 && <button disabled={busy} onClick={() => setBatch([])}>Dismiss batch results</button>}
      </section>}
      {totals && <div aria-label="Earned time totals" style={{ display: "grid", gap: 4, margin: "8px 0" }}>
        <div>{totals.available} min saved</div>
        <div>{totals.reserved} min reserved for review</div>
        <div>{totals.requested} min requested</div>
        <div>{totals.queued} min queued</div>
      </div>}
    {bank && bank.grants.length > 0 && <div aria-label="Time delivery results">
      <strong>Time delivery</strong>
      {bank.grants.slice(0, deliveryLimit).map((grant) => {
        const outcome = timeDeliveryOutcome(grant);
        const trace = traces.find((item) => item.grant.id === grant.id)!;
        return <div key={grant.id}>
          <p>{grant.minutes} minutes requested · {outcome.title}</p>
          <p>{outcome.detail}</p>
          <p>{householdDateTime(grant.created)}</p>
          <button style={{ margin: "6px 0" }} onClick={() => setTraceId(traceId === grant.id ? "" : grant.id)} aria-expanded={traceId === grant.id}>Delivery trace</button>
          {traceId === grant.id && <ul>{grantTraceLines(trace).map((line, index) => <li key={index}>{line}</li>)}</ul>}
        </div>;
      })}
      {bank.grants.length > deliveryLimit && <button style={{ margin: "6px 0" }} onClick={() => setDeliveryLimit(deliveryLimit + 10)}>Show more time deliveries</button>}
    </div>}
    {error && <p role="alert">{error}</p>}
    {bank && <div><strong>Earned-time history</strong>
      <p>Saved time stays held until the kid uses it. Queued time follows delivery windows. No extra Grit charge.</p>
      {bank.ledger.length === 0 && <p>No earned minutes yet.</p>}
      {bank.ledger.slice(0, historyLimit).map((row) => <div key={row.id}>
        <p>{row.kind === "earn" ? approvalTraceLabel(row) : `${householdDateTime(row.created)} · ${timeBankEventLabel(row.kind)} · ${row.minutes} min`}</p>
        {!!row.reason && <p>{row.reason}</p>}
        {!!row.capped_minutes && <p>{row.capped_minutes} min could not be saved because of the bank limit.</p>}
        {row.kind === "earn" && traces.filter((trace) => trace.sources.some(({ source }) => source.id === row.id)).map((trace) => <details key={trace.grant.id}>
          <summary>{householdDateTime(trace.grant.created)} · {timeDeliveryOutcome(trace.grant).title}</summary>
          <ul>{grantTraceLines(trace).map((line, index) => <li key={index}>{line}</li>)}</ul>
        </details>)}
      </div>)}
      {bank.ledger.length > historyLimit && <button style={{ marginTop: 6 }} onClick={() => setHistoryLimit(historyLimit + 10)}>Show more earned-time history</button>}
    </div>}
    </details>
    {bank && warning !== 0 && <p className="time-bank-warning" style={warning === 100 ? { color: "var(--danger)" } : undefined}>
      {timeBankWarningTitle(warning, bank.limit)}
    </p>}
  </section>;
}
