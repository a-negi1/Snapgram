import { useState } from "react";
import Brand from "../components/Brand.jsx";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
  signInWithPopup,
  sendPasswordResetEmail,
} from "firebase/auth";
import { auth, googleProvider } from "../firebase";
import { apiFetch } from "../api";

function Arrow() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 19 19 5M5 5h14v14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

export default function AuthPage({ onAuth, onProfileLoaded, onSigningUp }) {
  const [mode, setMode] = useState("login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState("");
  const [resetSent, setResetSent] = useState(false);

  function switchMode(m) { setMode(m); setError(""); setResetSent(false); setUsername(""); setDisplayName(""); }

async function ensureUserInDB({ uid, displayName, photoURL, usernameOverride }) {
    try {

const profile = await apiFetch("/api/users/me", {
        method: "POST",
        body: JSON.stringify({
          username: usernameOverride || displayName?.toLowerCase().replace(/\s+/g, "_") || uid.slice(0, 8),
          displayName: displayName || "",
          photoURL: photoURL || "",
        }),
      });
      if (onProfileLoaded) onProfileLoaded(profile);
    } catch {
      // Profile synchronization can retry after authentication.
    }
  }

  async function handleGoogleSignIn() {
    setError(""); setGoogleLoading(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const user = cred.user;
      await ensureUserInDB({
        uid: user.uid,
        displayName: user.displayName,
        photoURL: user.photoURL,
      });
      onAuth(user);
    } catch (e) {
      setError(e.message.replace("Firebase: ", "").replace(/\(auth.*\)\.?/, ""));
    }
    setGoogleLoading(false);
  }

  async function handleSubmit() {
    setError(""); setLoading(true);
    try {
      if (mode === "login") {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        onAuth(cred.user);
      } else {
        onSigningUp(true);
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await ensureUserInDB({
          uid: cred.user.uid,
          displayName: displayName || username,
          usernameOverride: username.toLowerCase().replace(/\s+/g, "_"),
        });
        await updateProfile(cred.user, { displayName: displayName || username });
        onAuth(cred.user);
      }
    } catch (e) {
      setError(e.message.replace("Firebase: ", "").replace(/\(auth.*\)\.?/, ""));
    } finally {
      if (mode === "signup") onSigningUp(false);
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    if (!email.trim()) { setError("Please enter your email address first."); return; }
    setError(""); setLoading(true);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setResetSent(true);
    } catch (e) {
      setError(e.message.replace("Firebase: ", "").replace(/\(auth.*\)\.?/, ""));
    }
    setLoading(false);
  }

  const isForgot = mode === "forgot";
  const isSignup = mode === "signup";

  return (
    <main className="auth-page">
      <section className="auth-story" aria-label="Share your world on Snapgram">
        <Brand />
        <div className="auth-story-copy">
          <h1>Life happens.<br />Share your <span>side of it.</span></h1>
          <p>The little things. The big days.<br />A place for everything that makes you, you.</p>
        </div>
        <div className="auth-photographs">
          <figure className="auth-photo auth-photo-main">
            <img src="/images/coast.jpg" alt="Golden sunlight spilling over a mountain landscape" width="1200" height="800" fetchPriority="high" />
            <figcaption>Some moments deserve to stay.</figcaption>
          </figure>
          <figure className="auth-photo auth-photo-detail">
            <img src="/images/lake.jpg" alt="A wooden boat on a quiet mountain lake" width="700" height="467" />
            <figcaption>A little further from ordinary.</figcaption>
          </figure>
          <span className="auth-photo-note">Out there.<br />Together.</span>
        </div>
        <div className="auth-story-footer"><span>Different lives. Shared moments.</span><span>Make it yours.</span></div>
      </section>
      <section className="auth-form-panel" aria-label="Your Snapgram account">
        <div className="auth-mobile-brand"><Brand /></div>
        <div className="auth-topline">{isSignup ? "Already part of the story?" : "New around here?"} <button type="button" onClick={() => switchMode(isSignup ? "login" : "signup")}>{isSignup ? "Sign in" : "Join Snapgram"}<Arrow /></button></div>
        <div className="auth-card">
          <h2>{isForgot ? "Let's get you back in." : isSignup ? "Your story starts here." : "Good to see you."}</h2>
          <p className="auth-tagline">{isForgot ? "A fresh password, and you're back to your people." : isSignup ? "Make a little space for your world." : "Sign in and catch up with your world."}</p>
          {error && <div className="auth-error" role="alert">{error}</div>}
          {resetSent && isForgot ? (
            <div className="reset-success" role="status">
              <h3>Check your inbox</h3>
              <p>We sent a password reset link to <strong>{email}</strong>.</p>
              <button className="auth-btn" onClick={() => switchMode("login")}>Back to sign in</button>
            </div>
          ) : (
            <>
              {!isForgot && <>
                <button className="auth-google-btn" onClick={handleGoogleSignIn} disabled={googleLoading || loading}>
                  <svg width="19" height="19" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                  </svg>
                  {googleLoading ? "Connecting..." : "Continue with Google"}
                </button>
                <div className="auth-or-row"><div className="auth-or-line" /><span className="auth-or-txt">or with email</span><div className="auth-or-line" /></div>
              </>}
              <form onSubmit={e => { e.preventDefault(); if (!loading && !googleLoading) { if (isForgot) handleForgotPassword(); else handleSubmit(); } }}>
                {isSignup && <div className="auth-name-fields">
                  <div className="auth-field"><label htmlFor="display-name" className="auth-field-label">Your name</label><input id="display-name" autoComplete="name" className="auth-input" placeholder="Alex Morgan" value={displayName} onChange={e => setDisplayName(e.target.value)} /></div>
                  <div className="auth-field"><label htmlFor="username" className="auth-field-label">Username</label><input id="username" autoComplete="username" className="auth-input" placeholder="alexmorgan" required value={username} onChange={e => setUsername(e.target.value)} /></div>
                </div>}
                <div className="auth-field"><label htmlFor="email" className="auth-field-label">Email address</label><input id="email" className="auth-input" type="email" autoComplete="email" placeholder="you@example.com" required value={email} onChange={e => setEmail(e.target.value)} /></div>
                {!isForgot && <div className="auth-field">
                  <div className="auth-label-row"><label htmlFor="password" className="auth-field-label">Password</label>{!isSignup && <button className="forgot-link" onClick={() => switchMode("forgot")} type="button">Forgot password?</button>}</div>
                  <input id="password" className="auth-input" type="password" autoComplete={isSignup ? "new-password" : "current-password"} placeholder={isSignup ? "At least 6 characters" : "Enter your password"} required minLength={isSignup ? 6 : undefined} value={password} onChange={e => setPassword(e.target.value)} />
                </div>}
                <button className="auth-btn" type="submit" disabled={loading || googleLoading}>{loading ? "One moment..." : isForgot ? "Send reset link" : isSignup ? "Create account" : "Sign in"}<Arrow /></button>
              </form>
              <div className="auth-toggle">{isForgot ? <button onClick={() => switchMode("login")}>Back to sign in</button> : isSignup ? <>Already have an account? <button onClick={() => switchMode("login")}>Sign in</button></> : <>Not part of the story yet? <button onClick={() => switchMode("signup")}>Create an account</button></>}</div>
            </>
          )}
        </div>
        <footer className="auth-watermark"><span>&copy; 2026 Snapgram</span><span>Made by Adheesh Negi</span></footer>
      </section>
    </main>
  );
}
