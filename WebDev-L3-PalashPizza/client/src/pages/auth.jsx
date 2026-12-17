import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Flame, LoaderCircle, LockKeyhole, Mail, UserRound } from 'lucide-react';
import { api, toApiError } from '../api';

const heroImage = 'https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=1400&q=85';

function AuthFrame({ mode, title, subtitle, children }) {
  const isLogin = mode === 'login';
  return (
    <main className="auth-premium">
      <header className="auth-premium-header">
        <Link to="/" className="auth-premium-brand" aria-label="Palash Pizza home">
          <span className="auth-premium-mark">P</span>
          <span>palash<span>pizza</span></span>
        </Link>
        <Link to="/" className="auth-back-link"><ArrowLeft size={15}/> Back to the menu</Link>
      </header>
      <div className="auth-premium-grid">
        <section className="auth-visual" style={{ backgroundImage: `linear-gradient(180deg, #17120a12 15%, #17120ad9 100%), url("${heroImage}")` }}>
          <div className="auth-visual-top"><span><Flame size={15}/> HAND STRETCHED. FIRE FINISHED.</span><span>PALASH PIZZA · Freetown</span></div>
          <div className="auth-visual-copy">
            <span className="auth-eyebrow">GOOD FOOD. GOOD COMPANY.</span>
            <h1>{isLogin ? <>Welcome<br/>back to the<br/><em>good stuff.</em></> : <>A seat at<br/>our table.<br/><em>Always.</em></>}</h1>
            <p>{isLogin ? 'Your next favourite is only a few clicks away. Come on in.' : 'Create your account, find your favourite, and let us bring something good to your day.'}</p>
          </div>
          <div className="auth-visual-bottom"><span>FRESHLY PREPARED</span><i/><span>MADE WITH CARE</span><i/><span>DELIVERED WITH LOVE</span></div>
        </section>
        <section className="auth-form-side">
          <div className="auth-form-card">
            <div className="auth-form-heading">
              <span className="auth-eyebrow">{isLogin ? 'YOUR TABLE IS READY' : 'JOIN THE PALASH TABLE'}</span>
              <h2>{title}</h2>
              <p>{subtitle}</p>
            </div>
            {children}
          </div>
          <p className="auth-legal">By continuing, you agree to use Palash Pizza responsibly. Your account details stay private.</p>
        </section>
      </div>
      <footer className="auth-premium-footer"><span>© 2026 PALASH PIZZA</span><span>GOOD FOOD. GOOD COMPANY. GOOD NIGHT.</span></footer>
    </main>
  );
}

function PasswordField({ label = 'Password', value, onChange, autoComplete = 'new-password', minLength = 8 }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="auth-field">
      <span>{label}</span>
      <span className="auth-input-wrap">
        <LockKeyhole size={17}/>
        <input type={visible ? 'text' : 'password'} value={value} onChange={onChange} minLength={minLength} maxLength={128} autoComplete={autoComplete} required/>
        <button type="button" className="auth-password-toggle" onClick={() => setVisible(current => !current)} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible}>
          {visible ? <EyeOff size={17}/> : <Eye size={17}/>}
        </button>
      </span>
      {autoComplete === 'new-password' && <small>Use 8–128 characters.</small>}
    </label>
  );
}

function AuthFeedback({ message, error = false }) {
  if (!message) return null;
  return <p className={`auth-feedback ${error ? 'is-error' : ''}`} role={error ? 'alert' : 'status'}>{message}</p>;
}

export function LoginPage({ onLogin }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const result = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email: email.trim(), password }) });
      onLogin(result.user);
      const requested = location.state?.from;
      navigate(requested?.pathname || (result.user.role === 'admin' ? '/admin' : '/'), { replace: true });
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthFrame mode="login" title="Sign in" subtitle="Good to have you back. Enter your details to continue.">
      <form className="auth-premium-form" onSubmit={submit}>
        <label className="auth-field"><span>Email address</span><span className="auth-input-wrap"><Mail size={17}/><input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="username" maxLength={254} placeholder="you@example.com" required/></span></label>
        <PasswordField label="Password" value={password} onChange={event => setPassword(event.target.value)} autoComplete="current-password"/>
        <div className="auth-form-options"><Link to="/forgot-password">Forgot password?</Link></div>
        <AuthFeedback message={error} error/>
        <button className="auth-submit" disabled={busy}>{busy ? <><LoaderCircle className="auth-spinner" size={17}/> Signing in…</> : <>Sign in to your account <ArrowRight size={17}/></>}</button>
      </form>
      <p className="auth-switch">New to Palash Pizza? <Link to="/register">Create an account</Link></p>
    </AuthFrame>
  );
}

export function RegisterPage() {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const result = await api('/auth/register', { method: 'POST', body: JSON.stringify({ name: name.trim(), email: email.trim(), password }) });
      setMessage(result.message || 'Your account was created. Check your email for the verification link.');
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthFrame mode="register" title="Create your account" subtitle="A few details, then you’re one step closer to something delicious.">
      {message ? <div className="auth-success-panel"><CheckCircle2 size={32}/><h3>You're on the list.</h3><p>{message}</p><button className="auth-submit" type="button" onClick={() => navigate('/resend-verification', { state: { email } })}>Resend verification email <ArrowRight size={17}/></button><p className="auth-switch">Already verified? <Link to="/login">Sign in</Link></p></div> : <form className="auth-premium-form" onSubmit={submit}>
        <label className="auth-field"><span>Your name</span><span className="auth-input-wrap"><UserRound size={17}/><input type="text" value={name} onChange={event => setName(event.target.value)} autoComplete="name" minLength={2} maxLength={80} placeholder="Your full name" required/></span></label>
        <label className="auth-field"><span>Email address</span><span className="auth-input-wrap"><Mail size={17}/><input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" maxLength={254} placeholder="you@example.com" required/></span></label>
        <PasswordField value={password} onChange={event => setPassword(event.target.value)}/>
        <div className="auth-password-rules"><span><CheckCircle2 size={13}/> At least 8 characters</span><span><CheckCircle2 size={13}/> Maximum 128 characters</span></div>
        <AuthFeedback message={error} error/>
        <button className="auth-submit" disabled={busy}>{busy ? <><LoaderCircle className="auth-spinner" size={17}/> Creating account…</> : <>Create account <ArrowRight size={17}/></>}</button>
      </form>}
      {!message && <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>}
    </AuthFrame>
  );
}


export function VerifyPage() {
  const { token } = useParams();

  const [state, setState] = useState({
    busy: false,
    error: '',
    message: ''
  });

  const verify = async () => {
    if (!token || state.busy) return;

    setState({ busy: true, error: '', message: '' });

    try {
      const result = await api('/auth/verify-email', {
        method: 'POST',
        body: JSON.stringify({ token })
      });

      setState({
        busy: false,
        error: '',
        message: result.message || 'Your email has been verified successfully.'
      });
    } catch (error) {
      setState({
        busy: false,
        error: toApiError(error),
        message: ''
      });
    }
  };

  return (
    <AuthFrame
      mode="login"
      title={
        !token
          ? 'Invalid verification link'
          : state.busy
            ? 'Verifying your email'
            : state.error
              ? 'Verification failed'
              : state.message
                ? 'You’re verified'
                : 'Verify your email'
      }
      subtitle={
        !token
          ? 'This verification link is missing its token.'
          : state.busy
            ? 'Just a moment while we confirm your email address.'
            : state.error || state.message || 'Click the button below to confirm your email address.'
      }
    >
      <div className="auth-success-panel">
        {state.busy ? (
          <LoaderCircle className="auth-spinner" size={30} />
        ) : state.error ? (
          <AuthFeedback message={state.error} error />
        ) : state.message ? (
          <CheckCircle2 size={32} />
        ) : null}

        {token && !state.message && (
          <button
            className="auth-submit"
            type="button"
            onClick={verify}
            disabled={state.busy}
          >
            {state.busy ? 'Verifying...' : 'Verify My Email'}
            {!state.busy && <ArrowRight size={17} />}
          </button>
        )}

        <Link className="auth-submit" to="/login">
          Continue to sign in <ArrowRight size={17} />
        </Link>
      </div>
    </AuthFrame>
  );
}
export function ResendVerificationPage() {
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try { const result = await api('/auth/resend-verification', { method: 'POST', body: JSON.stringify({ email: email.trim() }) }); setMessage(result.message); }
    catch (err) { setError(toApiError(err)); }
    finally { setBusy(false); }
  }
  return <AuthFrame mode="login" title="Resend verification" subtitle="Enter the email address you used to create your account."><form className="auth-premium-form" onSubmit={submit}><label className="auth-field"><span>Email address</span><span className="auth-input-wrap"><Mail size={17}/><input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required/></span></label><AuthFeedback message={error} error/><AuthFeedback message={message}/><button className="auth-submit" disabled={busy}>{busy ? 'Sending…' : 'Send verification email'} <ArrowRight size={17}/></button></form><p className="auth-switch"><Link to="/login">Back to sign in</Link></p></AuthFrame>;
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try { const result = await api('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email: email.trim() }) }); setMessage(result.message); }
    catch (err) { setError(toApiError(err)); }
    finally { setBusy(false); }
  }
  return <AuthFrame mode="login" title="Reset your password" subtitle="We'll send a reset link if an account matches that email."><form className="auth-premium-form" onSubmit={submit}><label className="auth-field"><span>Email address</span><span className="auth-input-wrap"><Mail size={17}/><input type="email" value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" required/></span></label><AuthFeedback message={error} error/><AuthFeedback message={message}/><button className="auth-submit" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'} <ArrowRight size={17}/></button></form><p className="auth-switch"><Link to="/login">Back to sign in</Link></p></AuthFrame>;
}

export function ResetPasswordPage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    try { const result = await api(`/auth/reset-password/${encodeURIComponent(token)}`, { method: 'POST', body: JSON.stringify({ password }) }); setMessage(result.message); }
    catch (err) { setError(toApiError(err)); }
    finally { setBusy(false); }
  }
  return <AuthFrame mode="register" title="Choose a new password" subtitle="Create a new password for your Palash Pizza account."><form className="auth-premium-form" onSubmit={submit}><PasswordField value={password} onChange={event => setPassword(event.target.value)}/><AuthFeedback message={error} error/><AuthFeedback message={message}/><button className="auth-submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'} <ArrowRight size={17}/></button></form>{message && <p className="auth-switch"><button type="button" className="auth-inline-button" onClick={() => navigate('/login')}>Continue to sign in</button></p>}</AuthFrame>;
}
