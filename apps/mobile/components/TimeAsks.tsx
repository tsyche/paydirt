import { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, View } from "react-native";
import { Button, Card, Dialog, Icon, Portal, RadioButton, Text, useTheme } from "react-native-paper";
import {
  createRefreshQueue, errorMessage, TIME_ASK_DENIALS, TIME_ASK_NOTE_MAX,
  type TimeAsk, type TimeAskDenial, type TimeOfferSuggestion, type User,
} from "@paydirt/shared";
import { client } from "../lib/client";
import { useRealtimeResume } from "../lib/useRealtimeResume";
import { TextInput } from "./TextInput";

export function KidTimeAsk({ childId, simple = false, onOpenChores }: {
  childId: string;
  simple?: boolean;
  onOpenChores?: () => void;
}) {
  const theme = useTheme();
  const [requests, setRequests] = useState<TimeAsk[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const load = useMemo(() => createRefreshQueue(async () => setRequests(await client.listCurrentTimeAsks(childId))), [childId]);
  const refresh = useCallback(() => { void load().catch(() => {}); }, [load]);
  useEffect(() => {
    let disposed = false;
    let stop: (() => Promise<void>) | undefined;
    refresh();
    void client.subscribeToTimeAsks(childId, refresh).then((unsub) => {
      if (disposed) void unsub();
      else { stop = unsub; refresh(); }
    }).catch(() => {});
    return () => { disposed = true; void stop?.(); };
  }, [childId, refresh]);
  useRealtimeResume(refresh, false);

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      const ask = await client.askForTime(note);
      setRequests((current) => [ask, ...current.filter((item) => item.id !== ask.id)]);
      setOpen(false);
      refresh();
    } catch (issue) {
      setError(errorMessage(issue));
      refresh();
    } finally { setBusy(false); }
  };
  const pending = requests.some((item) => item.status === "pending");

  return <Card mode="outlined">
    <Card.Content style={{ gap: 8 }}>
      {requests.map((item) => {
        const state = item.status === "denied"
          ? { icon: "close-circle-outline", text: item.denial_reason ?? "Request declined", color: theme.colors.error }
          : item.status === "pending"
            ? { icon: "clock-outline", text: "Waiting for a parent", color: theme.colors.onSurfaceVariant }
            : { icon: "star-outline", text: `Bonus chore offered · +${item.bonus_minutes ?? 0} min`, color: theme.colors.primary };
        return <View key={item.id} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Icon source={state.icon} color={state.color} size={simple ? 30 : 22} />
          <Text variant={simple ? "titleMedium" : "bodyMedium"} style={{ color: state.color, flex: 1 }}>{state.text}</Text>
        </View>;
      })}
      {onOpenChores && requests.some((item) => item.status === "offered") && <Button onPress={onOpenChores}>Open chores</Button>}
      <Button mode="contained-tonal" icon="clock-plus-outline" disabled={pending}
        contentStyle={simple ? { minHeight: 54 } : undefined}
        onPress={() => { setNote(""); setError(""); setOpen(true); }}>Ask for more time</Button>
    </Card.Content>
    <Portal><Dialog visible={open} onDismiss={() => { if (!busy) setOpen(false); }}>
      <Dialog.Title>Ask for more time</Dialog.Title>
      <Dialog.Content>
        <TextInput label="Optional note" accessibilityLabel="Optional note" maxLength={TIME_ASK_NOTE_MAX} multiline value={note} onChangeText={setNote} disabled={busy} />
        {error ? <Text accessibilityRole="alert" style={{ color: theme.colors.error }}>{error}</Text> : null}
      </Dialog.Content>
      <Dialog.Actions>
        <Button disabled={busy} onPress={() => setOpen(false)}>Cancel</Button>
        <Button loading={busy} disabled={busy} onPress={() => void send()}>Send request</Button>
      </Dialog.Actions>
    </Dialog></Portal>
  </Card>;
}

type Editor = { mode: "offer" | "deny"; ask: TimeAsk } | { mode: "nudge" };

export function ParentTimeAsks({ asks, kids, nudgesEnabled, onChanged }: {
  asks: TimeAsk[];
  kids: User[];
  nudgesEnabled?: boolean;
  onChanged: () => Promise<unknown>;
}) {
  const theme = useTheme();
  const [editor, setEditor] = useState<Editor | null>(null);
  const [nudgeKid, setNudgeKid] = useState("");
  const [suggestions, setSuggestions] = useState<TimeOfferSuggestion[]>([]);
  const [chore, setChore] = useState("");
  const [minutes, setMinutes] = useState("");
  const [reason, setReason] = useState<TimeAskDenial | "">("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const child = editor?.mode === "offer" ? editor.ask.child : editor?.mode === "nudge" ? nudgeKid : "";
  const kidName = (id: string) => kids.find((kid) => kid.id === id)?.display_name ?? "Kid";
  const show = (next: Editor | null) => {
    setSuggestions([]);
    setChore("");
    setMinutes("");
    setReason("");
    setError("");
    setNudgeKid("");
    setLoading(next?.mode === "offer");
    setEditor(next);
  };
  useEffect(() => {
    if (!child) return;
    let canceled = false;
    void client.getTimeOfferSuggestions(child)
      .then((items) => { if (!canceled) setSuggestions(items); })
      .catch((issue) => { if (!canceled) setError(errorMessage(issue)); })
      .finally(() => { if (!canceled) setLoading(false); });
    return () => { canceled = true; };
  }, [child, editor]);
  const send = async () => {
    if (!editor) return;
    setBusy(true);
    setError("");
    try {
      if (editor.mode === "deny" && reason) await client.denyTimeAsk(editor.ask.id, reason);
      if (editor.mode === "offer") await client.offerTimeChore(editor.ask.id, chore, Number(minutes));
      if (editor.mode === "nudge") await client.nudgeTimeChore(child, chore, Number(minutes));
      show(null);
      await onChanged();
    } catch (issue) {
      setError(errorMessage(issue));
      if ((issue as { status?: number }).status === 409) void onChanged();
    } finally { setBusy(false); }
  };
  const selectChore = (id: string) => {
    const picked = suggestions.find((item) => item.id === id);
    setChore(picked?.id ?? "");
    setMinutes(picked ? String(picked.minutes) : "");
  };
  const answered = editor && editor.mode !== "nudge" && !asks.some((ask) => ask.id === editor.ask.id);
  const validMinutes = Number(minutes) >= 5 && Number(minutes) <= 120 && Number(minutes) % 5 === 0;
  return <View style={{ gap: 8 }}>
    <Text variant="titleMedium">Time asks</Text>
    {asks.length === 0 && <Text>No time requests waiting.</Text>}
    {asks.map((ask) => <Card key={ask.id} mode="outlined">
      <Card.Content>
        <Text variant="titleMedium">{kidName(ask.child)} asked for more time</Text>
        {ask.note ? <Text>{ask.note}</Text> : null}
      </Card.Content>
      <Card.Actions>
        <Button onPress={() => show({ mode: "deny", ask })}>Decline</Button>
        <Button mode="contained" onPress={() => show({ mode: "offer", ask })}>Offer chore</Button>
      </Card.Actions>
    </Card>)}
    {nudgesEnabled && kids.length > 0 && <Button icon="bell-plus-outline" onPress={() => show({ mode: "nudge" })}>Send bonus chore nudge</Button>}
    {editor && <Portal><Dialog visible onDismiss={() => { if (!busy) show(null); }}>
      <Dialog.Title>{editor.mode === "nudge" ? "Send a bonus chore nudge" : `Reply to ${kidName(editor.ask.child)}`}</Dialog.Title>
      <Dialog.Actions>
        <Button disabled={busy} onPress={() => show(null)}>Cancel</Button>
        <Button loading={busy} disabled={busy || !!answered || (editor.mode === "deny" ? !reason : !chore || !validMinutes)} onPress={() => void send()}>
          {editor.mode === "deny" ? "Decline request" : editor.mode === "nudge" ? "Send nudge" : "Send offer"}
        </Button>
      </Dialog.Actions>
      <Dialog.ScrollArea><ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 325 }}>
        {answered ? <Text accessibilityRole="alert">This time request already has an answer.</Text> : <>
          {editor.mode === "nudge" && <RadioButton.Group value={nudgeKid} onValueChange={(id) => {
            if (id === nudgeKid) return;
            setNudgeKid(id);
            setSuggestions([]);
            setLoading(true);
            setChore("");
            setMinutes("");
            setError("");
          }}>
            <Text variant="titleSmall">Kid</Text>
            {kids.map((kid) => <RadioButton.Item key={kid.id} label={kid.display_name} value={kid.id} disabled={busy} />)}
          </RadioButton.Group>}
          {editor.mode === "deny" ? <RadioButton.Group value={reason} onValueChange={(value) => setReason(value as TimeAskDenial)}>
            {TIME_ASK_DENIALS.map((choice) => <RadioButton.Item key={choice} label={choice} value={choice} disabled={busy} />)}
          </RadioButton.Group> : child ? <>
            <Text variant="titleSmall">Chore</Text>
            {loading ? <Text>Loading chores…</Text> : !error && suggestions.length === 0 ? <Text>No eligible chores for this kid.</Text> : null}
            <RadioButton.Group value={chore} onValueChange={selectChore}>
              {suggestions.map((item) => <RadioButton.Item key={item.id} label={item.name} value={item.id} disabled={busy} />)}
            </RadioButton.Group>
            <TextInput label="Bonus minutes" accessibilityLabel="Bonus minutes" value={minutes} onChangeText={setMinutes} inputMode="numeric" disabled={busy} />
            <Text>The bonus adds to the chore’s regular reward and goes into saved time after approval.</Text>
          </> : null}
        </>}
        {error ? <Text accessibilityRole="alert" style={{ color: theme.colors.error }}>{error}</Text> : null}
      </ScrollView></Dialog.ScrollArea>
    </Dialog></Portal>}
  </View>;
}
