import { useState } from "react";
import { api } from "../api/client";
import { Icon } from "./Icon";

/** Shown when this device isn't allowed in yet: pair with a code, or sign in with the password. */
export function Gate({ status, message, onDone }: { status: number; message: string; onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (status === 0 || status >= 500) {
    return (
      <div className="gate">
        <div className="gateCard">
          <div className="brand"><Icon name="logo" className="brandMark" /><span className="brandName">ChillStation</span></div>
          <h1>Can't reach your station</h1>
          <p>{message} If you use the Windows app, make sure it's open. On a phone, check you're on the same Wi-Fi.</p>
          <button className="btn primary big" type="button" onClick={onDone}>Try again</button>
        </div>
      </div>
    );
  }

  const login = async () => {
    setBusy(true);
    setError("");
    try {
      await api.login(password);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="gate">
      <div className="ambient" aria-hidden="true"><div className="ambientGlow" /></div>
      <div className="gateCard">
        <div className="brand"><Icon name="logo" className="brandMark" /><span className="brandName">ChillStation</span></div>
        <h1>Connect this device</h1>
        <p>On the computer running ChillStation, open Settings and choose <strong>Connect a phone</strong>. Scan the QR code,
          or type the code it shows here.</p>
        <form onSubmit={(e) => { e.preventDefault(); location.assign(`/pair?code=${encodeURIComponent(code.replace(/[^a-z0-9]/gi, "").toUpperCase())}`); }}>
          <label className="field">
            <span>Pairing code</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD-1234"
              autoCapitalize="characters" autoComplete="one-time-code" maxLength={9} required />
          </label>
          <button className="btn primary big" type="submit" disabled={code.replace(/[^a-z0-9]/gi, "").length !== 8}>Connect</button>
        </form>
        <form style={{ marginTop: 22 }} onSubmit={(e) => { e.preventDefault(); void login(); }}>
          <label className="field">
            <span>Or sign in with the station password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn ghost big" type="submit" disabled={!password || busy}>Sign in</button>
        </form>
      </div>
    </div>
  );
}
