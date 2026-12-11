import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useRestaurant } from "../context/useRestaurant";

export default function Auth({ register = false }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const { login, register: createAccount, notify } = useRestaurant();
  const location = useLocation();
  const navigate = useNavigate();

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const user = register
        ? await createAccount(name, email, password)
        : await login(email, password);
      notify(register ? "Welcome to Heaven Hotel!" : `Welcome back, ${user.name.split(" ")[0]}!`);
      const destination = location.state?.from;
      navigate(destination || (user.role === "manager" ? "/dashboard" : user.role === "kitchen" ? "/kitchen" : "/my-orders"), { replace: true });
    } catch (issue) {
      setError(issue.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-wrap">
      <section className="auth-aside"><p className="eyebrow">Heaven Hotel · Nairobi</p><h2>A warm welcome,<br />every time.</h2><p>Come hungry, leave happy. Your table is ready when you are.</p></section>
      <section className="auth-form-panel">
        <p className="eyebrow">{register ? "Your place at our table" : "Good to see you again"}</p>
        <h1>{register ? "Create your account" : "Welcome back"}</h1>
        <p>{register ? "Sign up to keep track of your orders and favourites." : "Sign in to place an order and follow it to your table."}</p>
        <form onSubmit={submit}>
          {register && <label className="form-field">Your name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Alex Kamau" required minLength={2} /></label>}
          {register && <p className="muted-small">Account type: Customer. Manager and kitchen chef accounts are created by a manager.</p>}
          <label className="form-field">Email address<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" required /></label>
          <label className="form-field">Password<input type="password" autoComplete={register ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={register ? "At least 8 characters" : "Your password"} required minLength={register ? 8 : 1} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button type="submit" className="button-primary" disabled={submitting}>{submitting ? "One moment..." : register ? "Create account" : "Log in"}</button>
        </form>
        {!register && <div className="demo-box"><strong>Staff sign-in</strong><p>Staff accounts are created by a manager. Use your assigned email and password.</p></div>}
        {!register && <p className="auth-switch"><Link to="/forgot-password">Forgot your password?</Link></p>}
        <p className="auth-switch">{register ? "Already have an account? " : "New to Heaven Hotel? "}<Link to={register ? "/login" : "/register"}>{register ? "Log in" : "Create an account"}</Link></p>
      </section>
    </main>
  );
}
