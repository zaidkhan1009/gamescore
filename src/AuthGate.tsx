import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import type { Access } from "./access";
import { checkAccess, signIn, signOut } from "./store";

/** Shows the app, or the sign-in screen once the database requires it. */
export default function AuthGate({ children }: { children: (signOut: (() => void) | null) => ReactNode }) {
  const [state, setState] = useState<{ access: Access; signedIn: boolean } | null>(null);
  const check = useCallback(() => void checkAccess().then(setState), []);
  useEffect(check, [check]);

  const leave = () => void signOut().then(check);

  if (!state) return <main><p className="muted">Loading…</p></main>;
  if (state.access === "open") return children(state.signedIn ? leave : null);

  return (
    <main>
      <h1>🏓 Table Tennis Game Score</h1>
      {state.access === "notMember" ? (
        <section className="card">
          <p>This account is not on the players' list yet. Ask the owner to add it.</p>
          <button onClick={leave}>Sign out</button>
        </section>
      ) : (
        <SignIn onDone={check} />
      )}
    </main>
  );
}

function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const problem = await signIn(email.trim(), password);
    setBusy(false);
    if (problem) setError(problem);
    else onDone();
  }

  return (
    <form className="card" onSubmit={submit}>
      <h2>Sign in</h2>
      <label className="field">
        <span>Email</span>
        <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </label>
      <label className="field">
        <span>Password</span>
        <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" type="submit" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <p className="muted">Accounts are created by the owner.</p>
    </form>
  );
}
