import { Link } from 'react-router-dom';

export function Shell({ children, user, onLogout }) {
  return <main className="app-shell"><header><Link className="brand" to="/"><span className="brand-mark">P</span> Palash Pizza</Link><nav><Link to="/">The menu</Link>{user && <Link to="/orders">My orders</Link>}{user?.role === 'admin' && <Link to="/admin">Admin</Link>}</nav><div className="shell-right">{user ? <><Link to="/account" className="shell-user">Hi, {user.name}</Link><button className="text-button" onClick={onLogout}>Sign out</button></> : <><Link className="nav-cta" to="/login">Sign in <span>↗</span></Link><Link className="nav-cta" to="/register">Sign up <span>↗</span></Link></>}</div></header>{children}<footer><Link className="brand" to="/"><span className="brand-mark">P</span> Palash Pizza</Link><span>GOOD FOOD. GOOD COMPANY. GOOD NIGHT.</span></footer></main>;
}

export function AuthLayout({ title, caption, children }) {
  return <section className="auth-layout"><div className="auth-aside"><span className="eyebrow">A SEAT AT OUR TABLE</span><h1>{title}</h1><p>{caption}</p><span className="auth-decoration">✳</span></div><div className="auth-panel">{children}</div></section>;
}

export function Feedback({ message, error }) { return message ? <p className={error ? 'form-feedback error' : 'form-feedback'} role="status">{message}</p> : null; }

