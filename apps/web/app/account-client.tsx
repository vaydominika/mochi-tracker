"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AccountApplication, Button } from "@mochi/ui";
import { createWebAccountClient } from "../lib/auth-client";

export function WebAccountApplication({ manageAccount = false, autoGoogle = false, authError = "" }: { manageAccount?: boolean; autoGoogle?: boolean; authError?: string }) {
  const [code, setCode] = useState("");
  const [googleError, setGoogleError] = useState("");
  const started = useRef(false);
  const client = useMemo(() => createWebAccountClient(setCode), []);
  useEffect(() => {
    if (!autoGoogle || started.current) { return; }
    started.current = true;
    // Remove the auto-start flag before leaving, avoiding loops on reload/back.
    const url = new URL(window.location.href);
    url.searchParams.delete("provider");
    window.history.replaceState(null, "", url.pathname + url.search + url.hash);
    void client.startGoogleSignIn?.().catch(() => {
      setGoogleError("Google sign-in is temporarily unavailable. Please use email and password.");
    });
  }, [autoGoogle, client]);
  if (code) {
    return <main className="account-main">
      <section className="account-card">
        <h1>You’re signed in.</h1>
        <p className="account-intro">Return to Mochi to continue. If the app did not open, use this one-time sign-in code there.</p>
        <div className="account-field">
          <label htmlFor="desktop-sign-in-code">Sign-in code</label>
          <input id="desktop-sign-in-code" className="sign-in-code-input" readOnly value={code} autoComplete="off" spellCheck={false}
            onFocus={(event) => { event.currentTarget.select(); }}
            onBlur={(event) => { event.currentTarget.scrollLeft = 0; }} />
        </div>
        <div className="account-handoff-actions">
          <Button asChild><a href={`com.mochitracker.app://auth/callback#token=${encodeURIComponent(code)}`}>Open Mochi</a></Button>
        </div>
      </section>
    </main>;
  }
  if (autoGoogle && !googleError) {
    return <main className="account-main"><section className="account-card"><h1>Continue with Google</h1><p role="status">Opening Google sign-in…</p></section></main>;
  }
  const error = googleError || (authError === "account_not_linked" ? "This email already has a Mochi account. Sign in with your password." : authError ? "Google sign-in was cancelled or could not be completed. Please try again." : "");
  return <AccountApplication client={client} manageAccount={manageAccount} initialError={error} />;
}
