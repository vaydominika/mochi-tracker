"use client";
import { useEffect, useState } from "react";
import type { AccountClient, PushStatus } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { Mochi } from "./mascot";

// Turning reminders on for this device (NTF-01/02/11, PLT-03). The browser
// asks for permission only when the button is pressed, never on its own.
type WebState =
  | { kind: "checking" } | { kind: "unsupported"; reason: "insecure" | "install" | "browser" } | { kind: "denied" }
  | { kind: "ready"; status: PushStatus; subscription: PushSubscription | null };

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = `${base64}${"=".repeat((4 - base64.length % 4) % 4)}`.replaceAll("-", "+").replaceAll("_", "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) { bytes[index] = raw.charCodeAt(index); }
  return bytes;
}
function deviceLabel(): string {
  const agent = navigator.userAgent;
  if (/iPhone|iPad/u.test(agent)) { return /iPad/u.test(agent) ? "iPad" : "iPhone"; }
  if (/Android/u.test(agent)) { return "Android phone"; }
  if (/Windows/u.test(agent)) { return "Windows PC"; }
  if (/Macintosh/u.test(agent)) { return "Mac"; }
  return "This browser";
}
const isAppleMobile = () => /iPhone|iPad/u.test(navigator.userAgent);
const installed = () => window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && (navigator as { standalone?: boolean }).standalone === true);

// The Permissions API is the more reliable answer where it exists.
async function notificationPermission(): Promise<NotificationPermission> {
  try {
    const state = (await navigator.permissions.query({ name: "notifications" })).state;
    return state === "prompt" ? "default" : state;
  } catch { return Notification.permission; }
}
async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  return navigator.serviceWorker.ready;
}

function DesktopReminders({ test }: { test: () => Promise<void> }) {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return <div className="reminders-panel">
    <div className="reminders-hero"><Mochi mood="happy" size={56} /><p>While Mochi is open on this computer, it gives you a little nudge when a task’s reminder comes round. Choose reminders for a task in its editor, under <strong>Remind me</strong>.</p></div>
    {message && <p className="account-message" role="status">{message}</p>}
    {error && <p className="account-error" role="alert">{error}</p>}
    <Button variant="outline" onClick={() => { setMessage(""); setError(""); void test().then(() => { setMessage("A sample reminder is on its way to your screen."); }).catch(() => { setError("This computer didn’t show the reminder. Check that notifications are allowed for Mochi in your system settings."); }); }}>Send a test</Button>
    <p className="field-help">For reminders on your phone, open Mochi there and turn them on in Settings.</p>
  </div>;
}

export function RemindersPanel({ client }: { client: AccountClient }) {
  const [state, setState] = useState<WebState>({ kind: "checking" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const desktop = client.testDesktopNotification;

  useEffect(() => {
    if (desktop) { return; }
    let current = true;
    void (async () => {
      if (!window.isSecureContext) { setState({ kind: "unsupported", reason: "insecure" }); return; }
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        setState({ kind: "unsupported", reason: isAppleMobile() && !installed() ? "install" : "browser" }); return;
      }
      if (await notificationPermission() === "denied") { if (current) { setState({ kind: "denied" }); } return; }
      try {
        const existing = await navigator.serviceWorker.getRegistration("/");
        const subscription = existing ? await existing.pushManager.getSubscription() : null;
        const status = await client.tasks({ kind: "push-status", endpoint: subscription?.endpoint ?? null });
        if (current && status.kind === "push") { setState({ kind: "ready", status, subscription: status.subscribed ? subscription : null }); }
      } catch { if (current) { setError("We couldn’t check reminders just now. Check your connection and try again."); setState({ kind: "unsupported", reason: "browser" }); } }
    })();
    return () => { current = false; };
  }, [client, desktop]);

  if (desktop) { return <DesktopReminders test={desktop} />; }

  async function run(action: () => Promise<void>) {
    setBusy(true); setMessage(""); setError("");
    try { await action(); }
    catch (cause) { setError(cause instanceof Error && cause.message ? cause.message : "That didn’t work. Please try again."); }
    finally { setBusy(false); }
  }
  async function turnOn(publicKey: string) {
    const permission = await Notification.requestPermission();
    if (permission !== "granted") { setState(permission === "denied" ? { kind: "denied" } : state); if (permission !== "denied") { setError("Mochi needs your permission to send reminders here."); } return; }
    const worker = await registration();
    let subscription = await worker.pushManager.getSubscription();
    // A subscription made for another server's key cannot be reused.
    if (subscription) { await subscription.unsubscribe(); }
    subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
    const json = subscription.toJSON();
    const status = await client.tasks({ kind: "subscribe-push", label: deviceLabel(), subscription: { endpoint: subscription.endpoint, keys: { p256dh: json.keys?.p256dh ?? "", auth: json.keys?.auth ?? "" } } });
    if (status.kind === "push") { setState({ kind: "ready", status, subscription }); setMessage("Reminders are on for this device. Lovely!"); }
  }
  async function turnOff(subscription: PushSubscription) {
    const status = await client.tasks({ kind: "unsubscribe-push", endpoint: subscription.endpoint });
    await subscription.unsubscribe().catch(() => false);
    if (status.kind === "push") { setState({ kind: "ready", status, subscription: null }); setMessage("Reminders are off for this device."); }
  }

  let body;
  if (state.kind === "checking") { body = <p role="status">Checking this device…</p>; }
  else if (state.kind === "unsupported") {
    body = <p className="reminders-note">{state.reason === "insecure"
      ? "Reminders need Mochi to be opened from a secure (https) address. On this computer, Mochi at 127.0.0.1 or localhost works too."
      : state.reason === "install"
        ? <>On iPhone and iPad, add Mochi to your Home Screen first: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>. Open Mochi from there and come back to this page.</>
        : "This browser can’t show reminders. Try Chrome, Edge, Firefox or Safari."}</p>;
  } else if (state.kind === "denied") {
    body = <p className="reminders-note">Notifications are blocked for Mochi in this browser. Allow them in the browser’s site settings, then reload this page.</p>;
  } else if (!state.status.publicKey) {
    body = <p className="reminders-note">This Mochi server can’t send reminders yet.</p>;
  } else if (state.subscription) {
    const subscription = state.subscription;
    body = <>
      <p className="reminders-on"><span className="reminders-dot" aria-hidden="true" />Reminders are on for this device.</p>
      <div className="reminders-actions">
        <Button disabled={busy} onClick={() => { void run(async () => { await client.tasks({ kind: "test-push", endpoint: subscription.endpoint }); setMessage("A sample reminder is on its way."); }); }}>Send a test</Button>
        <Button variant="outline" disabled={busy} onClick={() => { void run(() => turnOff(subscription)); }}>Turn off here</Button>
      </div>
    </>;
  } else {
    const publicKey = state.status.publicKey;
    body = <Button disabled={busy} onClick={() => { void run(() => turnOn(publicKey)); }}>{busy ? "Turning on…" : "Turn on reminders here"}</Button>;
  }
  return <div className="reminders-panel">
    <div className="reminders-hero"><Mochi mood="happy" size={56} /><p>Mochi can nudge you when a task’s reminder comes round, even when the page is closed. Choose reminders for a task in its editor, under <strong>Remind me</strong>.</p></div>
    {message && <p className="account-message" role="status">{message}</p>}
    {error && <p className="account-error" role="alert">{error}</p>}
    {body}
    {state.kind === "ready" && state.status.devices > 0 && <p className="field-help">Reminders are on for {state.status.devices} device{state.status.devices === 1 ? "" : "s"} in all.</p>}
  </div>;
}
