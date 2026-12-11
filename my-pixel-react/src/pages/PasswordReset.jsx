import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  confirmPasswordReset,
  requestPasswordReset,
} from "../services/restaurantApi";

function PasswordResetLayout({ eyebrow, title, description, children }) {
  return (
    <main className="auth-wrap">
      <section className="auth-aside">
        <p className="eyebrow">Heaven Hotel · Nairobi</p>
        <h2>A warm welcome,<br />every time.</h2>
        <p>Come hungry, leave happy. Your table is ready when you are.</p>
      </section>
      <section className="auth-form-panel">
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
        <p>{description}</p>
        {children}
      </section>
    </main>
  );
}

export function PasswordResetRequest() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const response = await requestPasswordReset(email);
      setMessage(response.detail);
    } catch (issue) {
      setError(issue.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PasswordResetLayout
      eyebrow="Account recovery"
      title="Reset your password"
      description="Enter the email address on your account. If it matches an account, we’ll send a one-time reset link."
    >
      {message ? (
        <div className="demo-box" role="status">
          <p>{message}</p>
          <p>In local development, the reset email appears in the Django terminal.</p>
        </div>
      ) : (
        <form onSubmit={submit}>
          <label className="form-field">
            Email address
            <input
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="button-primary" disabled={submitting}>
            {submitting ? "Sending..." : "Send reset link"}
          </button>
        </form>
      )}
      <p className="auth-switch"><Link to="/login">Back to login</Link></p>
    </PasswordResetLayout>
  );
}

export function PasswordResetConfirm() {
  const { uid, token } = useParams();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (password !== confirmation) {
      setError("The passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await confirmPasswordReset(uid, token, password);
      setMessage(response.detail);
    } catch (issue) {
      setError(issue.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PasswordResetLayout
      eyebrow="Account recovery"
      title="Choose a new password"
      description="Use a strong password you have not used on this account before."
    >
      {message ? (
        <div className="demo-box" role="status">
          <p>{message}</p>
          <p><Link to="/login">Continue to login</Link></p>
        </div>
      ) : (
        <form onSubmit={submit}>
          <label className="form-field">
            New password
            <input
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              minLength={8}
              required
            />
          </label>
          <label className="form-field">
            Confirm new password
            <input
              type="password"
              autoComplete="new-password"
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              minLength={8}
              required
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="button-primary" disabled={submitting}>
            {submitting ? "Saving..." : "Save new password"}
          </button>
        </form>
      )}
      <p className="auth-switch"><Link to="/login">Back to login</Link></p>
    </PasswordResetLayout>
  );
}
