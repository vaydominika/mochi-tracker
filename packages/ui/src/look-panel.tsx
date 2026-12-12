"use client";

import { useId, useRef, useState } from "react";
import { RadioGroup, Switch } from "radix-ui";
import type { AccountClient, Appearance, Look } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { Mochi } from "./mascot";
import { applyLook } from "./look";
import { useSettings } from "./personal-space";

const appearances: { value: Appearance; label: string; description: string }[] = [
  { value: "light", label: "Light", description: "Rice milk and strawberries, all day long." },
  { value: "dark", label: "Dark", description: "Warm cocoa, kind to sleepy eyes." },
  { value: "system", label: "Match this device", description: "Light by day, dark by night, as your device prefers." },
];

function Swatch({ appearance }: { appearance: Appearance }) {
  return <span className={`look-swatch look-swatch-${appearance}`} aria-hidden="true"><span /><span /><span /></span>;
}

type Shown = Look & { showLevel: boolean };

/** Mascot switch (PLT-06), level switch and appearance (SYS-06). Each change saves at once and syncs to the account's other clients. */
export function LookPanel({ client }: { client: AccountClient }) {
  const { state, save, retry } = useSettings(client);
  // The look being shown. Controls stay enabled while saving so keyboard focus is never dropped;
  // saves run one after another and only the latest choice reports back.
  const [shown, setShown] = useState<Shown | null>(null);
  const latest = useRef<Shown | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const prefix = useId();

  if (state.status === "loading") { return <p role="status">Checking your appearance…</p>; }
  if (state.status === "error") { return <><p className="account-error" role="alert">We couldn’t load your appearance settings. Check your connection and try again.</p><Button onClick={retry}>Try again</Button></>; }
  const settings = state.settings;
  if (!settings) { return <p className="field-help">Finish setting up your space first, then come back to choose its look.</p>; }
  const look: Shown = shown ?? { showMascot: settings.showMascot, appearance: settings.appearance, showLevel: settings.showLevel };

  function change(next: Partial<Shown>, saved: string) {
    if (!settings) { return; }
    const target: Shown = { ...look, ...next };
    const dates = { timezone: settings.timezone, weekStart: settings.weekStart, dateFormat: settings.dateFormat };
    latest.current = target;
    setShown(target); setError(""); setMessage("");
    applyLook(target);
    queue.current = queue.current.then(async () => {
      try {
        await save({ ...dates, ...target });
        if (latest.current === target) { setMessage(saved); }
      } catch {
        if (latest.current === target) {
          setShown(null); applyLook(settings);
          setError("That change could not be saved. Check your connection and try again.");
        }
      }
    });
  }

  return <div className="look-panel">
    {error && <p className="account-error" role="alert">{error}</p>}
    {message && <p className="account-message" role="status">{message}</p>}
    <div className="look-mascot">
      <Mochi mood="hello" size={56} />
      <div className="look-mascot-text">
        <label htmlFor={`${prefix}-mascot`}>Show Mochi</label>
        <p id={`${prefix}-mascot-help`} className="field-help">The little mochi who greets you, cheers when you finish things and waits with you. Everything works the same without it.</p>
      </div>
      <Switch.Root id={`${prefix}-mascot`} className="look-switch" checked={look.showMascot} aria-describedby={`${prefix}-mascot-help`}
        onCheckedChange={(checked) => { void change({ showMascot: checked }, checked ? "Mochi is back. Hello again!" : "Mochi is resting now. You can bring it back any time."); }}>
        <Switch.Thumb className="look-switch-thumb" />
      </Switch.Root>
    </div>
    <div className="look-mascot look-level">
      <span className="look-level-badge" aria-hidden="true">★</span>
      <div className="look-mascot-text">
        <label htmlFor={`${prefix}-level`}>Show my level</label>
        <p id={`${prefix}-level-help`} className="field-help">Each task you finish earns a few points, and a little more for important ones. Fill the bar to go up a level. Your points keep counting while it is hidden.</p>
      </div>
      <Switch.Root id={`${prefix}-level`} className="look-switch" checked={look.showLevel} aria-describedby={`${prefix}-level-help`}
        onCheckedChange={(checked) => { void change({ showLevel: checked }, checked ? "Your level is back on My Day." : "Your level is hidden. Your points still count."); }}>
        <Switch.Thumb className="look-switch-thumb" />
      </Switch.Root>
    </div>
    <fieldset className="look-appearance">
      <legend>Appearance</legend>
      <RadioGroup.Root className="look-options" value={look.appearance} aria-label="Appearance"
        onValueChange={(value) => { const choice = appearances.find((option) => option.value === value); if (choice) { void change({ appearance: choice.value }, `Appearance saved: ${choice.label}.`); } }}>
        {appearances.map((option) => <RadioGroup.Item key={option.value} value={option.value} id={`${prefix}-${option.value}`} className="look-option" aria-describedby={`${prefix}-${option.value}-help`}>
          <Swatch appearance={option.value} />
          <span className="look-option-text"><span className="look-option-label">{option.label}</span><span id={`${prefix}-${option.value}-help`} className="look-option-help">{option.description}</span></span>
          <RadioGroup.Indicator className="look-option-check" aria-hidden="true">✓</RadioGroup.Indicator>
        </RadioGroup.Item>)}
      </RadioGroup.Root>
    </fieldset>
  </div>;
}
