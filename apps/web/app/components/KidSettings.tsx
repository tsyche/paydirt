import { useState } from "react";
import { errorMessage, featureTip, formatTime12, kidAccent, parseGoodsRateOverride, type Household, type User } from "@paydirt/shared";
import { client } from "../lib/client";
import { DeliveryOverrides } from "./DeliveryOverrides";
import { leaveSettingsEditor, SettingsSection } from "./SettingsSection";

type Props = { kid: User; onSaved: () => void };

function AvatarSection({ kid, colors, onSaved }: Props & { colors: readonly string[] }) {
  const stored = () => ({
    avatar: kid.avatar_emoji ?? "",
    color: kidAccent(kid.color, colors[0]!),
    rate: String(kid.goods_rate || ""),
  });
  const [before, setBefore] = useState(stored);
  const [draft, setDraft] = useState(stored);
  const now = stored();
  return (
    <SettingsSection
      id={`${kid.id}:avatar`}
      kidName={kid.display_name}
      title="Avatar & rate"
      name="avatar & rate"
      summary={<>
        {now.avatar || "No emoji"} <span aria-label={`Colour ${now.color}`} style={{ display: "inline-block", width: 12, height: 12, borderRadius: "50%", background: now.color }} />
        {" · "}{now.rate ? `${now.rate} per $1` : "Household rate"}
      </>}
      dirty={JSON.stringify(before) !== JSON.stringify(draft)}
      onOpen={() => { setBefore(stored()); setDraft(stored()); }}
      onSave={async () => {
        await client.pb.collection("users").update(kid.id, {
          avatar_emoji: draft.avatar.trim(),
          color: draft.color,
          goods_rate: parseGoodsRateOverride(draft.rate),
        });
        onSaved();
      }}
    >
      <div className="kid-settings-row">
        <input
          placeholder="Emoji (e.g. 🦊)"
          aria-label="Emoji"
          value={draft.avatar}
          onChange={(e) => setDraft({ ...draft, avatar: e.target.value })}
          style={{ width: 190 }}
          title="Click the picture at the top of the card to use a photo instead"
        />
        <div className="inline" style={{ gap: 4 }}>
          {colors.map((c) => (
            <button
              key={c}
              type="button"
              title={c}
              onClick={() => setDraft({ ...draft, color: c })}
              style={{
                width: 24,
                height: 24,
                borderRadius: "50%",
                backgroundColor: c,
                border: draft.color === c ? "3px solid var(--md-on-surface)" : "2px solid transparent",
                padding: 0,
                boxShadow: draft.color === c ? "0 0 0 2px var(--md-surface)" : "none",
              }}
            />
          ))}
        </div>
        <input
          type="number"
          placeholder="Goods rate (per $1)"
          aria-label="Goods rate (per $1)"
          value={draft.rate}
          onChange={(e) => setDraft({ ...draft, rate: e.target.value })}
          style={{ width: 150 }}
          min={0}
        />
      </div>
    </SettingsSection>
  );
}

function DigestSection({ kid, onSaved }: Props) {
  const stored = () => ({ digest_weekday: kid.digest_weekday ?? "", digest_weekend: kid.digest_weekend ?? "" });
  const [before, setBefore] = useState(stored);
  const [draft, setDraft] = useState(stored);
  const shown = (value: string) => value ? formatTime12(value) : "not set";
  return (
    <SettingsSection
      id={`${kid.id}:digest`}
      kidName={kid.display_name}
      title="Chore summary"
      name="chore summary"
      summary={`Weekdays ${shown(stored().digest_weekday)} · Weekends ${shown(stored().digest_weekend)}`}
      dirty={JSON.stringify(before) !== JSON.stringify(draft)}
      onOpen={() => { setBefore(stored()); setDraft(stored()); }}
      onSave={async () => { await client.pb.collection("users").update(kid.id, draft); onSaved(); }}
    >
      <label className="muted" style={{ fontSize: 13 }} title={featureTip("chore_digest")}>
        weekdays{" "}
        <input type="time" aria-label="Chore summary weekday time" value={draft.digest_weekday}
          onChange={(e) => setDraft({ ...draft, digest_weekday: e.target.value })} />{" "}
        weekends{" "}
        <input type="time" aria-label="Chore summary weekend time" value={draft.digest_weekend}
          onChange={(e) => setDraft({ ...draft, digest_weekend: e.target.value })} />
      </label>
    </SettingsSection>
  );
}

function FamilyLinkSection({ kid, onSaved }: Props) {
  const stored = () => ({ fl_child_id: kid.fl_child_id ?? "", fl_device_id: kid.fl_device_id ?? "" });
  const [before, setBefore] = useState(stored);
  const [draft, setDraft] = useState(stored);
  return (
    <SettingsSection
      id={`${kid.id}:familylink`}
      kidName={kid.display_name}
      title="Family Link"
      name="Family Link"
      summary={stored().fl_child_id && stored().fl_device_id ? "Connected" : "Not set"}
      dirty={JSON.stringify(before) !== JSON.stringify(draft)}
      onOpen={() => { setBefore(stored()); setDraft(stored()); }}
      onSave={async () => {
        await client.pb.collection("users").update(kid.id, { fl_child_id: draft.fl_child_id.trim(), fl_device_id: draft.fl_device_id.trim() });
        onSaved();
      }}
    >
      <div className="kid-settings-row">
        <input placeholder="Family Link child ID" aria-label="Family Link child ID" title={featureTip("fl_ids")}
          value={draft.fl_child_id} onChange={(e) => setDraft({ ...draft, fl_child_id: e.target.value })} style={{ width: 190 }} />
        <input placeholder="Family Link device ID" aria-label="Family Link device ID" title={featureTip("fl_ids")}
          value={draft.fl_device_id} onChange={(e) => setDraft({ ...draft, fl_device_id: e.target.value })} style={{ width: 190 }} />
      </div>
    </SettingsSection>
  );
}

function Modes({ kid, onSaved }: Props) {
  const [error, setError] = useState("");
  const toggle = (field: "calm_mode" | "simplified_mode", next: boolean) => {
    setError("");
    client.pb.collection("users").update(kid.id, { [field]: next }).then(onSaved).catch((e) => setError(errorMessage(e)));
  };
  return (
    <section className="kid-section" aria-label="Modes">
      <strong>Modes</strong>
      <div className="kid-settings-row">
        <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }} title="Quieter kid home: no badge shelf, confetti, or count-up">
          <input type="checkbox" checked={!!kid.calm_mode} onChange={(e) => toggle("calm_mode", e.target.checked)} />
          Calm mode
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 4, cursor: "pointer" }} title={featureTip("simplified_mode")}>
          <input type="checkbox" checked={!!kid.simplified_mode} onChange={(e) => toggle("simplified_mode", e.target.checked)} />
          Simplified mode
        </label>
        <span className="muted">Saved as soon as you tap.</span>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

export function KidSettings({ kid, household, colors, onSaved }: Props & { household: Household | null; colors: readonly string[] }) {
  const [open, setOpen] = useState(false);
  if (!open) {
    return (
      <button className="sm" style={{ fontSize: 13 }} onClick={() => setOpen(true)}>
        ⚙️ Edit avatar & settings
      </button>
    );
  }
  // Closing unmounts the sections, so ask first if one of this kid's has unsaved changes.
  const close = () => { if (leaveSettingsEditor()) setOpen(false); };
  return (
    <div className="panel-full kid-settings">
      <div className="settings-row-head">
        <strong>{kid.display_name}'s settings</strong>
        <button type="button" className="sm" onClick={close}>Close settings</button>
      </div>
      <AvatarSection kid={kid} colors={colors} onSaved={onSaved} />
      <DeliveryOverrides kid={kid} household={household} onSaved={onSaved} />
      <DigestSection kid={kid} onSaved={onSaved} />
      <FamilyLinkSection kid={kid} onSaved={onSaved} />
      <Modes kid={kid} onSaved={onSaved} />
    </div>
  );
}
