"use client";

import { useEffect, useState } from "react";
import { errorMessage, type ShoppingItem } from "@paydirt/shared";
import { client } from "../lib/client";

export function ShoppingList() {
  const [rows, setRows] = useState<ShoppingItem[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function reload() {
    setRows(await client.listShoppingItems());
  }

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    const refresh = () => {
      void client.listShoppingItems().then((items) => { if (active) setRows(items); })
        .catch((e) => { if (active) setError(errorMessage(e)); });
    };
    refresh();
    void client.subscribeToShoppingList(refresh).then((stop) => {
      if (!active) stop();
      else { unsubscribe = stop; refresh(); }
    }).catch(() => {});
    return () => { active = false; unsubscribe?.(); };
  }, []);

  async function run(action?: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action) await action();
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const open = rows?.filter((row) => row.status === "requested") ?? [];
  const past = rows?.filter((row) => row.status !== "requested") ?? [];
  return (
    <section aria-label="Shopping list">
      <div className="row">
        <h2>Shopping list</h2>
        <button type="button" disabled={busy} onClick={() => void run()}>Refresh</button>
      </div>
      <form className="card inline" onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) void run(async () => { await client.requestShoppingItem(name); setName(""); });
      }}>
        <label>Item name<input maxLength={80} value={name} onChange={(event) => setName(event.target.value)} disabled={busy} /></label>
        <button type="submit" className="primary" disabled={busy || !name.trim()}>Add item</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {!rows && !error && <p>Loading shopping list…</p>}
      {rows && open.length === 0 && <p className="muted">No items to buy.</p>}
      {open.map((item) => (
        <article className="card row" key={item.id}>
          <div>
            <strong>{item.name}</strong>
            {!!item.expand?.requested_by?.length && <div className="muted">{item.expand.requested_by.map((user) => user.display_name).join(", ")}</div>}
          </div>
          <div className="inline">
            <button disabled={busy} onClick={() => void run(() => client.resolveShoppingItem(item.id, "dismissed"))}>Dismiss</button>
            <button className="primary" disabled={busy} onClick={() => void run(() => client.resolveShoppingItem(item.id, "bought"))}>Bought</button>
          </div>
        </article>
      ))}
      {past.length > 0 && <details className="card">
        <summary>Shopping history</summary>
        <ul>{past.map((item) => <li key={item.id}>{item.name} · {item.status === "bought" ? "Bought" : "Dismissed"}</li>)}</ul>
      </details>}
    </section>
  );
}
