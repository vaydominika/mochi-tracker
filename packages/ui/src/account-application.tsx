"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type FormEvent } from "react";
import { Tabs } from "radix-ui";
import type { AccountClient, AccountUser } from "@mochi/api-contracts";
import { Button } from "./components/button";
import { Disclosure } from "./components/disclosure";
import { GoogleSignInButton } from "./components/google-sign-in-button";
import { Brand } from "./brand";
import { Mochi } from "./mascot";
import { PersonalSpace, PreferencesPanel } from "./personal-space";
import { LookPanel } from "./look-panel";
import { RemindersPanel } from "./reminders-panel";
import { applyLook, restoreLook } from "./look";

type Mode = "sign-in" | "sign-up" | "forgot" | "reset" | "verify" | "account" | "home" | "tasks" | "calendar" | "routines" | "stickies" | "week";

function Field({ label, ...props }: ComponentProps<"input"> & { label: string }) {
  const id = useId();
  return <div className="account-field"><label htmlFor={id}>{label}</label><input id={id} {...props} /></div>;
}

function value(event: FormEvent<HTMLFormElement>, name: string): string {
  return String(new FormData(event.currentTarget).get(name) || "");
}

export function AccountApplication({ client, apiBaseUrl = "", manageAccount = false, initialError = "" }: { client: AccountClient; apiBaseUrl?: string; manageAccount?: boolean; initialError?: string }) {
  const [user, setUser] = useState<AccountUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Mode>("sign-in");
  const [token, setToken] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const [googlePending, setGooglePending] = useState(false);
  const emailLink = useRef<{ action: string | null; token: string | null } | null>(null);
  const accountIdentity = useRef<string | null>(null);
  const accountRequest = useRef(0);

  // Open in the last signed-in look until the account's synced settings arrive.
  useLayoutEffect(() => { restoreLook(); }, []);

  useEffect(() => {
    let active = true;
    const fragment = new URLSearchParams(window.location.hash.slice(1));
    // Preserve the fragment across React Strict Mode's development effect replay.
    emailLink.current ??= { action: fragment.get("action"), token: fragment.get("token") };
    if (emailLink.current.token) { window.history.replaceState(null, "", window.location.pathname + window.location.search); }
    const refresh = (initial = false) => {
      const request = ++accountRequest.current;
      void client.getAccount().then((account) => {
        if (!active || request !== accountRequest.current) { return; }
        const action = emailLink.current?.action;
        const linkToken = emailLink.current?.token;
        const identityChanged = accountIdentity.current !== (account?.id ?? null);
        accountIdentity.current = account?.id ?? null;
        setUser(account);
        if (!account) { applyLook(null); }
        if (initial || identityChanged) {
          setMode(linkToken && (action === "verify" || action === "reset") ? action : account ? (initial && manageAccount ? "account" : "home") : "sign-in");
        }
        if (linkToken) { setToken(linkToken); }
        setLoading(false);
      }).catch(() => {
        if (active && request === accountRequest.current) { setError("We couldn’t reach Mochi. Check your connection and try again."); setLoading(false); }
      });
    };
    refresh(true);
    const unsubscribe = client.onAccountChange?.(() => { refresh(); });
    return () => { active = false; unsubscribe?.(); };
  }, [client, manageAccount]);

  function navigate(next: Mode) { setMode(next); setMessage(""); setError(""); setGooglePending(false); }

  function signInWithGoogle() {
    void run(async () => {
      await client.startGoogleSignIn?.();
      if (client.submitCode) {
        setGooglePending(true);
        setMessage("Finish Google sign-in in your browser, then return to Mochi.");
      }
    });
  }

  async function run(action: () => Promise<void>) {
    setBusy(true); setError(""); setMessage("");
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  }

  async function refreshAccount() {
    const request = ++accountRequest.current;
    const account = await client.getAccount();
    if (request !== accountRequest.current) { return null; }
    accountIdentity.current = account?.id ?? null;
    setUser(account);
    return account;
  }

  async function signOut() {
    await client.signOut(); applyLook(null); accountRequest.current++; accountIdentity.current = null; setUser(null); navigate("sign-in");
  }

  if (!loading && user && (mode === "home" || mode === "tasks" || mode === "calendar" || mode === "routines" || mode === "stickies" || mode === "week")) {
    return <PersonalSpace key={user.id} client={client} user={user} view={mode} apiBaseUrl={apiBaseUrl} onSettings={() => { navigate("account"); }} onHome={() => { navigate("home"); }} onTasks={() => { navigate("tasks"); }} onCalendar={() => { navigate("calendar"); }} onRoutines={() => { navigate("routines"); }} onStickies={() => { navigate("stickies"); }} onWeek={() => { navigate("week"); }} />;
  }

  const headings: Record<Mode, string> = {
    "sign-in": "Welcome back.", "sign-up": "Make yourself at home.", forgot: "A fresh start.",
    reset: "Choose a new password.", verify: "Confirm your email.", account: "Settings", home: "My Day", tasks: "Tasks", calendar: "Calendar", routines: "Routines", stickies: "Stickies", week: "My week",
  };

  const status = <>
    {error && <p className="account-error" role="alert">{error}</p>}
    {message && <p className="account-message" role="status">{message}</p>}
  </>;

  if (mode === "account" || (loading && manageAccount)) {
    return (
      <div className="mochi-shell account-shell">
        <a className="skip-link" href="#account-content">Skip to content</a>
        <header className="brand-bar"><Brand /><span className="brand-caption">A little room for everyday life.</span></header>
        <main id="account-content" className="account-main settings-main">
          <section className="account-card settings-card" aria-labelledby="account-heading" aria-busy={busy || loading}>
            <Mochi className="account-mascot" mood="hello" size={88} />
            <h1 id="account-heading">{loading ? "Opening your space…" : headings[mode]}</h1>
            {loading ? <p role="status">Checking your account…</p> : <>
              {status}
              {mode === "account" && user && <>
                <p className="account-intro account-email">Signed in as {user.email}</p>
                <Tabs.Root defaultValue="account" className="settings-tabs">
                  <Tabs.List aria-label="Settings"><Tabs.Trigger value="account">Account</Tabs.Trigger><Tabs.Trigger value="preferences">Preferences</Tabs.Trigger><Tabs.Trigger value="appearance">Appearance</Tabs.Trigger><Tabs.Trigger value="reminders">Reminders</Tabs.Trigger></Tabs.List>
                  <Tabs.Content value="account">
                <Tabs.Root defaultValue="profile" className="account-tabs">
                  <Tabs.List aria-label="Account settings"><Tabs.Trigger value="profile">Profile</Tabs.Trigger><Tabs.Trigger value="email">Email</Tabs.Trigger><Tabs.Trigger value="password">Password</Tabs.Trigger></Tabs.List>
                  <Tabs.Content value="profile"><form onSubmit={(event) => { event.preventDefault(); const name = value(event, "name"); void run(async () => { await client.updateProfile(name); await refreshAccount(); setMessage("Your name has been saved."); }); }}>
                    <Field label="Your name" name="name" required maxLength={80} defaultValue={user.name} autoComplete="name" /><Button type="submit" disabled={busy}>Save name</Button>
                  </form></Tabs.Content>
                  <Tabs.Content value="email"><p className="field-help">Approve the change in your current inbox, then verify the new address.</p><form onSubmit={(event) => { event.preventDefault(); const email = value(event, "email"); void run(async () => { await client.changeEmail(email); setMessage("Check your current inbox to approve the email change."); }); }}>
                    <Field label="New email address" name="email" type="email" required maxLength={254} autoComplete="email" /><Button type="submit" disabled={busy}>Change email</Button>
                  </form></Tabs.Content>
                  <Tabs.Content value="password"><form onSubmit={(event) => { event.preventDefault(); const current = value(event, "currentPassword"); const next = value(event, "newPassword"); void run(async () => { await client.changePassword(current, next); setMessage("Password changed. Your other sessions have been signed out."); }); }}>
                    <Field label="Current password" name="currentPassword" type="password" required autoComplete="current-password" /><Field label="New password" name="newPassword" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /><Button type="submit" disabled={busy}>Change password</Button>
                  </form></Tabs.Content>
                </Tabs.Root>
                  </Tabs.Content>
                  <Tabs.Content value="preferences"><PreferencesPanel key={user.id} client={client} onHome={() => { navigate("home"); }} /></Tabs.Content>
                  <Tabs.Content value="appearance"><LookPanel key={user.id} client={client} /></Tabs.Content>
                  <Tabs.Content value="reminders"><RemindersPanel key={user.id} client={client} /></Tabs.Content>
                </Tabs.Root>
                <div className="account-links"><button onClick={() => { navigate("home"); }}>Back to My Day</button><button disabled={busy} onClick={() => { void run(signOut); }}>Sign out</button></div>
              </>}
            </>}
          </section>
        </main>
        <footer className="account-footer">Life happens. Mochi remembers.</footer>
      </div>
    );
  }

  // Signed out: the phone-first welcome from the design canvas (board 7). Mochi and
  // the name sit above one soft card; the ways out of the form sit under it.
  return (
    <div className="mochi-shell auth-shell">
      <a className="skip-link" href="#account-content">Skip to content</a>
      <main id="account-content" className="auth-main">
        <div className="auth-hero">
          <span className="auth-badge"><Mochi mood="happy" size={140} /></span>
          <p className="auth-wordmark">mochi</p>
          <p className="auth-tagline">Life happens. Mochi remembers.</p>
        </div>
        <section className="account-card auth-card" aria-labelledby="account-heading" aria-busy={busy || loading}>
          <h1 id="account-heading" className={!loading && mode === "sign-in" ? "sr-only" : undefined}>{loading ? "Opening your space…" : headings[mode]}</h1>
          {loading ? <p role="status">Checking your account…</p> : <>
            {status}

            {mode === "sign-in" && <>
              <form onSubmit={(event) => { event.preventDefault(); const email = value(event, "email"); const password = value(event, "password"); void run(async () => { await client.signIn({ email, password }); const account = await refreshAccount(); if (account) { navigate("home"); } }); }}>
                <Field label="Email" name="email" type="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" />
                <Field label="Password" name="password" type="password" required maxLength={128} autoComplete="current-password" />
                <Button type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</Button>
              </form>
              {client.startGoogleSignIn && <><p className="auth-or" aria-hidden="true">or</p><GoogleSignInButton onClick={signInWithGoogle} disabled={busy} /></>}
              {googlePending && client.submitCode && <Disclosure label="Having trouble returning to Mochi?">
                  <p>If Google sign-in finished but the browser cannot return to Mochi, copy its sign-in code here.</p>
                  <form onSubmit={(event) => { event.preventDefault(); const code = value(event, "code"); void run(async () => { await client.submitCode?.(code); const account = await refreshAccount(); if (account) { navigate("home"); } }); }}>
                    <Field label="Sign-in code" name="code" required minLength={16} maxLength={2048} autoComplete="off" />
                    <Button type="submit" disabled={busy}>Finish signing in</Button>
                  </form>
              </Disclosure>}
            </>}

            {mode === "sign-up" && <>
              <p className="account-intro">Create a private account. No sample tasks or calendar connection required.</p>
              <form onSubmit={(event) => { event.preventDefault(); const name = value(event, "name"); const email = value(event, "email"); const password = value(event, "password"); void run(async () => { await client.signUp({ name, email, password }); navigate("sign-in"); setMessage("Check your email to verify your address, then sign in. If you already have an account, use Sign in or reset your password."); }); }}>
                <Field label="Your name" name="name" required maxLength={80} autoComplete="name" />
                <Field label="Email" name="email" type="email" required maxLength={254} autoComplete="email" placeholder="you@example.com" />
                <Field label="Password" name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" />
                <p className="field-help">Use 12–128 characters. A memorable passphrase works well.</p>
                <Button type="submit" disabled={busy}>{busy ? "Creating your account…" : "Create account"}</Button>
              </form>
              {client.startGoogleSignIn && <><p className="auth-or" aria-hidden="true">or</p><GoogleSignInButton onClick={signInWithGoogle} disabled={busy} /></>}
            </>}

            {mode === "forgot" && <>
              <p className="account-intro">Enter your email. If an account exists, we’ll send a password reset link.</p>
              <form onSubmit={(event) => { event.preventDefault(); const email = value(event, "email"); void run(async () => { await client.requestReset(email); setMessage("If an account exists for this address, a reset email is on its way."); }); }}>
                <Field label="Email" name="email" type="email" required autoComplete="email" placeholder="you@example.com" /><Button type="submit" disabled={busy}>Send reset link</Button>
              </form>
            </>}

            {mode === "reset" && <>
              <p className="account-intro">Choose a new password for your account.</p>
              <form onSubmit={(event) => { event.preventDefault(); const password = value(event, "password"); void run(async () => { await client.resetPassword(token, password); emailLink.current = null; setToken(""); setUser(null); setMode("sign-in"); setMessage("Password changed. Sign in with your new password."); }); }}>
                <Field label="New password" name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /><Button type="submit" disabled={busy}>Reset password</Button>
              </form>
            </>}

            {mode === "verify" && <>
              <p className="account-intro">Confirm the email link you opened. This link can be used once.</p>
              <Button disabled={busy || !token} onClick={() => { void run(async () => { await client.verifyEmail(token); emailLink.current = null; setToken(""); setMessage("Email confirmed. If you are changing your address, check the new inbox for the next step. Otherwise, return to sign in."); }); }}>Confirm email</Button>
            </>}
          </>}
        </section>
        {!loading && <div className="auth-links">
          {mode === "sign-in" && <>
            <button onClick={() => { navigate("forgot"); }}>Forgot your password?</button>
            <button onClick={() => { navigate("sign-up"); }}>New here? Create an account</button>
            <Disclosure label="Need a verification email?">
              <form className="verification-resend" onSubmit={(event) => { event.preventDefault(); const email = value(event, "email"); void run(async () => { await client.resendVerification(email); setMessage("If this address needs verification, an email is on its way."); }); }}>
                <Field label="Email to verify" name="email" type="email" required autoComplete="email" /><Button type="submit" variant="outline" disabled={busy}>Resend</Button>
              </form>
            </Disclosure>
          </>}
          {mode === "sign-up" && <button onClick={() => { navigate("sign-in"); }}>Already have an account? Sign in</button>}
          {mode === "forgot" && <button onClick={() => { navigate("sign-in"); }}>Back to sign in</button>}
          {mode === "verify" && <button onClick={() => { navigate(user ? "account" : "sign-in"); }}>Continue</button>}
        </div>}
      </main>
    </div>
  );
}
