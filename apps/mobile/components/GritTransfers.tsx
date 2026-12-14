import { CurrencyAmountInput } from "./CurrencyAmountInput";
import { useKidPreview } from "../lib/kidPreview";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Button, Card, HelperText, Text } from "react-native-paper";
import { createRefreshQueue, errorMessage, householdDateTime, type CurrencyTransaction, type User } from "@paydirt/shared";
import { client } from "../lib/client";
import { useRealtimeResume } from "../lib/useRealtimeResume";

type Payment = { recipient: string; name: string; amount: number; key: string };

export function GritTransfers({ user, available, currency, goodsRate, onSent }: {
  user: User; available: number; currency: string; goodsRate: number; onSent: () => Promise<void>;
}) {
  const readOnly = !!useKidPreview();
  const [open, setOpen] = useState(false);
  const [siblings, setSiblings] = useState<User[] | null>(null);
  const [history, setHistory] = useState<CurrencyTransaction[]>([]);
  const [recipient, setRecipient] = useState<User>();
  const [input, setInput] = useState("");
  const [pending, setPending] = useState<Payment>();
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const running = useRef(false);
  const storageKey = `paydirt-grit-transfer:${user.id}`;

  const loadHistory = useMemo(() => createRefreshQueue(async () => {
    try { setHistory(await client.listGritTransfers(user.id)); }
    catch (e) { setError(errorMessage(e)); }
  }), [user.id]);
  useRealtimeResume(loadHistory, false);
  useEffect(() => {
    void loadHistory();
    let active = true;
    let unsubscribe: (() => void) | undefined;
    void client.pb.collection("currency_transactions").subscribe("*", () => void loadHistory(), {
      filter: client.pb.filter("user = {:user} && type = 'transfer'", { user: user.id }),
    }).then((stop) => {
      if (active) unsubscribe = stop; else stop();
    }).catch(() => { /* Foreground refresh and opening the card still reload history. */ });
    return () => { active = false; unsubscribe?.(); };
  }, [loadHistory, user.id]);
  useEffect(() => {
    if (readOnly) return;
    void AsyncStorage.getItem(storageKey).then((raw) => {
      if (raw) { setPending(JSON.parse(raw) as Payment); setOpen(true); }
      setReady(true);
    }).catch((e) => setError(errorMessage(e)));
  }, [storageKey, readOnly]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void loadHistory();
    void client.listChildren(user.household).then((kids) => {
      if (active) setSiblings(kids.filter((kid) => kid.id !== user.id));
    }).catch((e) => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [loadHistory, open, user.household, user.id]);

  const normalized = input.replace(",", ".");
  const amount = Number(normalized);
  const valid = /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(normalized) &&
    Number.isSafeInteger(Math.round(amount * 100)) && amount > 0 && amount <= available + 1e-9;
  async function send() {
    if (readOnly || running.current || !ready || (!pending && (!recipient || !valid))) return;
    const payment = pending ?? (recipient && {
      recipient: recipient.id, name: recipient.display_name, amount, key: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    });
    if (!payment) return;
    running.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await AsyncStorage.setItem(storageKey, JSON.stringify(payment));
      setPending(payment);
      await client.sendGrit(payment.recipient, payment.amount, payment.key);
      await AsyncStorage.removeItem(storageKey);
      setPending(undefined);
      setInput("");
      setRecipient(undefined);
      setNotice(`Sent ${payment.amount} ${currency} to ${payment.name}.`);
      await Promise.all([onSent(), loadHistory()]);
    } catch (e) {
      setError(errorMessage(e));
      // A validation rejection happens before any debit. Keep uncertain results
      // so a repeat tap or app restart retries exactly the same payment.
      if ((e as { status?: number }).status === 400) {
        try { await AsyncStorage.removeItem(storageKey); setPending(undefined); }
        catch (storageError) { setError(errorMessage(storageError)); }
      }
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <Card mode="outlined">
      <Card.Content style={{ gap: 8 }}>
        <Button onPress={() => { setError(""); setOpen(!open); }}>{open ? "Hide payments" : `Send ${currency}${history.length ? " · Payment history" : ""}`}</Button>
        {open && <>
          {pending ? <Text>Payment to {pending.name} · {pending.amount} {currency}</Text> : <>
            {siblings && siblings.length > 0 ? <>
              <Text variant="titleSmall">Pay a kid</Text>
              <Text>{Math.floor((available + 1e-9) * 100) / 100} {currency} available to send</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {siblings.map((kid) => <Button key={kid.id} mode={recipient?.id === kid.id ? "contained" : "outlined"} accessibilityState={{ selected: recipient?.id === kid.id }} disabled={busy} onPress={() => setRecipient(kid)}>{kid.display_name}</Button>)}
              </View>
              <CurrencyAmountInput label={`Amount (${currency})`} currency={currency} goodsRate={goodsRate} gritDecimals={2} value={input} onChangeText={setInput} maxLength={16} editable={!busy && !readOnly} />
            </> : siblings && <Text>Payments need another kid in your household.</Text>}
          </>}
          {(pending || !!siblings?.length) && <Button mode="contained" loading={busy} disabled={readOnly || busy || !ready || (!pending && (!recipient || !valid))} onPress={() => void send()}>
            {pending ? "Retry payment" : recipient && valid ? `Send ${amount} to ${recipient.display_name}` : `Send ${currency}`}
          </Button>}
          {!!error && <HelperText type="error" visible>{error}</HelperText>}
          {!!notice && <Text accessibilityLiveRegion="polite">{notice}</Text>}
          <Text variant="titleSmall">Recent payments</Text>
          {history.length === 0 && <Text>No payments yet.</Text>}
          {history.map((entry) => <Text key={entry.id}>{entry.amount > 0 ? "+" : ""}{entry.amount} {currency} · {entry.reason} · {householdDateTime(entry.created)}</Text>)}
        </>}
      </Card.Content>
    </Card>
  );
}
