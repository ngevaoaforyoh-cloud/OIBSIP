import { useEffect, useMemo, useRef, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight, Check, ChevronDown, Clock3, Flame, Heart, MapPin, Menu as MenuIcon, Minus, Plus, Search, ShoppingBag, Sparkles, X } from 'lucide-react';
import { api, toApiError } from './api';
import { formatMoney } from './currency';
import { useModalFocus } from './utils/useModalFocus';
import { Shell } from './pages/shared';
import { AdminPage, ForgotPasswordPage, LoginPage, OrdersPage, RegisterPage, RequireUser, ResendVerificationPage, ResetPasswordPage, VerifyPage } from './pages';
import CustomerSupportChat from './pages/CustomerSupportChat';
import './support.css';

const categoryList = ['All pizzas', 'Vegetarian', 'Classic', 'Spicy', 'Special'];
const isValidMenuSlug = (id) =>
  typeof id === 'string' &&
  /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id);
const markImageUnavailable = event => { event.currentTarget.dataset.unavailable = 'true'; };
const loadCart = () => {
  try {
    const cart = JSON.parse(localStorage.getItem('palashCart') || '[]');

    return Array.isArray(cart)
      ? cart.filter(line =>
          line &&
          Number.isInteger(line.quantity) &&
          line.quantity >= 1 &&
          line.quantity <= 10 &&
          (
            isValidMenuSlug(line.productId) ||
            (
              line.productId === 'custom' &&
              Array.isArray(line.ingredients) &&
              line.ingredients.length >= 3 &&
              line.ingredients.length <= 30 &&
              line.ingredients.every(id => /^[a-f\d]{24}$/i.test(id)) &&
              new Set(line.ingredients).size === line.ingredients.length
            )
          )
        ).slice(0, 12)
      : [];
  } catch {
    return [];
  }
};
const loadSavedPizzas = () => {
  try {
    const saved = JSON.parse(
      localStorage.getItem('palashSavedPizzas') || '[]'
    );

    return Array.isArray(saved)
      ? [...new Set(saved.filter(isValidMenuSlug))]
      : [];
  } catch {
    return [];
  }
};
function Header({ user, cartCount, onCart, onLogout }) {
  return <>
    <header className="pp-header"><Link to="/" className="pp-brand" aria-label="Palash Pizza home"><span className="pp-brand-mark">P</span><span>palash<span>pizza</span></span></Link>
      <nav className="pp-desktop-nav"><a href="#menu">Menu</a><a href="#story">Our story</a><a href="#delivery">Delivery</a></nav>
      <div className="pp-header-actions">{user ? <><Link className="pp-orders-link" to="/orders">My orders</Link>{user.role === 'admin' && <Link className="pp-admin-link" to="/admin">Admin</Link>}<Link className="pp-account-link" to="/account">Hi, {user.name}</Link><button className="pp-signout-link" onClick={onLogout}>Sign out</button></> : <><Link className="pp-orders-link" to="/login">Sign in</Link><Link className="pp-signup-link" to="/register">Create account</Link></>}<button className="pp-cart-button" onClick={onCart} aria-label={`Open bag, ${cartCount} items`}><ShoppingBag size={18}/><span>Your bag</span><b>{cartCount}</b></button></div>
    </header>
    <nav className="pp-mobile-nav" aria-label="Mobile navigation"><a href="#home"><span>⌂</span>Home</a><a href="#menu"><MenuIcon size={18}/>Menu</a><button onClick={onCart}><ShoppingBag size={18}/>Bag <b>{cartCount}</b></button>{user ? <><Link to={user.role === 'admin' ? '/admin' : '/orders'}><span>{user.role === 'admin' ? '⌂' : '▤'}</span>{user.role === 'admin' ? 'Admin' : 'Orders'}</Link><Link to="/account"><span>◉</span>Account</Link><button onClick={onLogout}><span>↪</span>Sign out</button></> : <><Link to="/login"><span>↪</span>Sign in</Link><Link to="/register"><span>＋</span>Sign up</Link></>}</nav>
  </>;
}

function PizzaCard({ pizza, onOpen, onAdd, favorite, onFavorite }) {
  return <article className="pizza-card">
    <button className="pizza-card-image" onClick={() => onOpen(pizza)} aria-label={`View ${pizza.name}`}><img src={pizza.image} alt={pizza.name} loading="lazy" onError={markImageUnavailable}/><span className="pizza-badge">{pizza.badge}</span><span className="pizza-image-arrow"><ArrowUpRight size={17}/></span></button>
    <div className="pizza-card-body"><div className="pizza-card-title"><div><span className="pizza-category-label">{pizza.category}</span><h3>{pizza.name}</h3></div><button className={`favorite-button ${favorite ? 'is-favorite' : ''}`} aria-label={favorite ? `Remove ${pizza.name} from saved pizzas` : `Save ${pizza.name}`} aria-pressed={favorite} title={favorite ? 'Saved' : 'Save for later'} onClick={() => onFavorite(pizza.id)}><Heart size={17} fill={favorite ? 'currentColor' : 'none'}/></button></div><p>{pizza.description}</p><div className="pizza-card-bottom"><strong>{formatMoney(pizza.price)}</strong><button className="add-button" disabled={!pizza.available} onClick={() => onAdd(pizza)}>{pizza.available ? <><Plus size={16}/> Add</> : 'Sold out'}</button></div></div>
  </article>;
}

function ProductDialog({ pizza, onClose, onAdd, onCustomize }) {
  const dialogRef = useRef(null);
  useModalFocus(dialogRef, Boolean(pizza));
  if (!pizza) return null;
  return <div className="pp-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section ref={dialogRef} className="product-dialog" role="dialog" aria-modal="true" aria-labelledby="product-title"><button className="icon-button dialog-close" onClick={onClose} aria-label="Close details"><X/></button><img className="product-dialog-image" src={pizza.image} alt={pizza.name} onError={markImageUnavailable}/><div className="product-dialog-content"><span className="eyebrow">{pizza.category} · {pizza.badge}</span><h2 id="product-title">{pizza.name}</h2><p>{pizza.description}</p><h3>Made with</h3><div className="product-ingredients">{pizza.ingredients.map(item => <span key={item.id}><Check size={14}/>{item.name}</span>)}</div><div className="product-dialog-bottom"><strong>{formatMoney(pizza.price)}</strong><button className="pp-button pp-button-orange" disabled={!pizza.available} onClick={() => onAdd(pizza)}><Plus size={17}/> Add to bag</button></div><button className="text-link" onClick={() => onCustomize(pizza)}>Make it your own <ArrowRight size={15}/></button></div></section></div>;
}

function CartDrawer({ open, cart, menu, inventory, onClose, onQuantity, onRemove, paymentMethod, setPaymentMethod, onCheckout, onDeliveryEdit, busy, user }) {
  const dialogRef = useRef(null);
  useModalFocus(dialogRef, open);
  const [delivery, setDelivery] = useState({ name: user?.name || '', phone: user?.phone || '', address: user?.savedAddresses?.[0]?.address || '', instructions: '' });
  useEffect(() => setDelivery(current => ({ ...current, name: user?.name || current.name, phone: user?.phone || current.phone, address: current.address || user?.savedAddresses?.[0]?.address || '' })), [user?.name, user?.phone, user?.savedAddresses]);
  const getLine = line => {
    if (line.productId === 'custom') {
      const ingredients = line.ingredients.map(id => inventory.find(item => item._id === id)).filter(Boolean);
      return { name: 'Your custom pizza', ingredients, image: 'https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=500&q=75', price: ingredients.reduce((sum, item) => sum + item.price, 0) };
    }
    const product = menu.find(item => item.id === line.productId);
    return { name: product?.name || 'Pizza', ingredients: product?.ingredients || [], image: product?.image, price: product?.price || 0 };
  };
  const subtotal = cart.reduce((sum, line) => sum + getLine(line).price * line.quantity, 0);
  if (!open) return null;
  return <div className="pp-overlay cart-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><aside ref={dialogRef} className="cart-drawer" role="dialog" aria-modal="true" aria-labelledby="cart-title"><div className="cart-head"><div><span className="eyebrow">A GOOD CHOICE</span><h2 id="cart-title">Your bag <span>({cart.reduce((sum, item) => sum + item.quantity, 0)})</span></h2></div><button className="icon-button" aria-label="Close bag" onClick={onClose}><X/></button></div>
    {!cart.length ? <div className="cart-empty"><span className="cart-empty-icon"><ShoppingBag/></span><h3>Your bag is waiting</h3><p>Pick a pizza and we’ll get the oven going.</p><button className="pp-button pp-button-dark" onClick={onClose}>Explore the menu <ArrowRight size={16}/></button></div> : <form className="checkout-form" onSubmit={onCheckout}>
      <div className="cart-items">{cart.map(line => { const pizza = getLine(line); return <article className="cart-item" key={`${line.productId}-${line.ingredients?.join('-') || ''}`}><img src={pizza.image} alt="" onError={markImageUnavailable}/><div className="cart-item-copy"><strong>{pizza.name}</strong><small>{pizza.ingredients.map(item => item.name).join(' · ')}</small><b>{formatMoney(pizza.price * line.quantity)}</b><div className="quantity-control"><button type="button" onClick={() => onQuantity(line, line.quantity - 1)} aria-label="Decrease quantity"><Minus size={13}/></button><span>{line.quantity}</span><button type="button" onClick={() => onQuantity(line, line.quantity + 1)} aria-label="Increase quantity"><Plus size={13}/></button><button type="button" className="remove-item" onClick={() => onRemove(line)}>Remove</button></div></div></article>; })}</div>
      <div className="checkout-fields"><div className="checkout-section-heading"><span>01</span><div><b>Delivery details</b><small>Where should we bring your pizza?</small></div></div><label>Full name<input name="name" required maxLength="80" value={delivery.name} onChange={event => { onDeliveryEdit(); setDelivery({ ...delivery, name: event.target.value }); }}/></label><label>Phone number<input name="phone" required type="tel" autoComplete="tel" placeholder="+232 76 000 000" pattern="\+?[0-9][0-9 ]{5,19}" value={delivery.phone} onChange={event => { onDeliveryEdit(); setDelivery({ ...delivery, phone: event.target.value }); }}/></label>{user?.savedAddresses?.length > 0 && <label>Saved address<select value={user.savedAddresses.some(item => item.address === delivery.address) ? delivery.address : ''} onChange={event => { onDeliveryEdit(); setDelivery({ ...delivery, address: event.target.value }); }}><option value="">Enter a different address</option>{user.savedAddresses.map((item, index) => <option key={`${item.label}-${index}`} value={item.address}>{item.label} · {item.address}</option>)}</select></label>}<label>Delivery address<textarea name="address" required minLength="8" maxLength="300" rows="2" placeholder="Street, area, city" value={delivery.address} onChange={event => { onDeliveryEdit(); setDelivery({ ...delivery, address: event.target.value }); }}/></label><label>Instructions <span className="optional-label">Optional</span><textarea name="instructions" maxLength="500" rows="2" placeholder="Gate code, nearby landmark…" value={delivery.instructions} onChange={event => { onDeliveryEdit(); setDelivery({ ...delivery, instructions: event.target.value }); }}/></label>
      <div className="checkout-section-heading payment-heading"><span>02</span><div><b>Payment</b><small>Choose what works for you</small></div></div><label className={`payment-choice ${paymentMethod === 'cash_on_delivery' ? 'is-selected' : ''}`}><input type="radio" value="cash_on_delivery" checked={paymentMethod === 'cash_on_delivery'} onChange={() => setPaymentMethod('cash_on_delivery')}/><span><b>Cash on Delivery</b><small>Pay when your order arrives</small></span><span className="payment-choice-icon">Le</span></label><label className={`payment-choice ${paymentMethod === 'simulated_online' ? 'is-selected' : ''}`}><input type="radio" value="simulated_online" checked={paymentMethod === 'simulated_online'} onChange={() => setPaymentMethod('simulated_online')}/><span><b>Demo online payment</b><small>Demo only · no money is charged</small></span><span className="payment-choice-icon">DEMO</span></label>
      </div>
      <div className="checkout-summary"><div><span>Subtotal</span><b>{formatMoney(subtotal)}</b></div><div><span>Delivery</span><b>Confirmed after address</b></div><div className="checkout-total"><span>Total</span><strong>{formatMoney(subtotal)}</strong></div><p>Delivery charges are not included in this demo checkout.</p><button className="pp-button pp-button-orange pp-full" disabled={busy || !user}>{busy ? 'Placing your order…' : !user ? 'Sign in to continue' : 'Place order'}<ArrowRight size={17}/></button>{!user && <Link to="/login" className="signin-checkout-link">Sign in or create an account</Link>}</div>
    </form>}
  </aside></div>;
}

function Storefront({ user, onLogout }) {
  const navigate = useNavigate();
  const [catalog, setCatalog] = useState([]);
  const [menu, setMenu] = useState([]);
  const [selected, setSelected] = useState({});
  const [cart, setCart] = useState(loadCart);
  const [savedPizzas, setSavedPizzas] = useState(loadSavedPizzas);
  const [category, setCategory] = useState('All pizzas');
  const [query, setQuery] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [cartOpen, setCartOpen] = useState(false);
  const [activePizza, setActivePizza] = useState(null);
  const [paymentMethod, setPaymentMethodState] = useState('cash_on_delivery');
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [sortMode, setSortMode] = useState('featured');
  const checkoutInFlight = useRef(false);
  const idempotencyKey = useRef(null);
  const groups = useMemo(() => Object.groupBy ? Object.groupBy(catalog, item => item.category) : catalog.reduce((all, item) => ((all[item.category] ||= []).push(item), all), {}), [catalog]);

  useEffect(() => {
    let active = true;
    Promise.all([api('/inventory'), api('/menu')]).then(([items, products]) => { if (active) { setCatalog(items); setMenu(products); } }).catch(error => { if (active) setNotice(toApiError(error)); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);
  useEffect(() => { try { localStorage.setItem('palashCart', JSON.stringify(cart)); } catch {} }, [cart]);
  useEffect(() => { try { localStorage.setItem('palashSavedPizzas', JSON.stringify(savedPizzas)); } catch {} }, [savedPizzas]);
  useEffect(() => { if (user?.preferredPaymentMethod) setPaymentMethodState(user.preferredPaymentMethod); }, [user?.preferredPaymentMethod]);
  useEffect(() => {
    if (!cartOpen && !activePizza) return undefined;
    const priorOverflow = document.body.style.overflow;
    const closeOnEscape = event => { if (event.key === 'Escape') { setCartOpen(false); setActivePizza(null); } };
    document.body.style.overflow = 'hidden'; window.addEventListener('keydown', closeOnEscape);
    return () => { document.body.style.overflow = priorOverflow; window.removeEventListener('keydown', closeOnEscape); };
  }, [cartOpen, activePizza]);

  const chosen = catalog.filter(item => selected[item._id]);
  const builderTotal = chosen.reduce((sum, item) => sum + item.price, 0);
  const filteredMenu = menu.filter(pizza => (category === 'All pizzas' || (category === 'Saved' ? savedPizzas.includes(pizza.id) : pizza.category === category)) && `${pizza.name} ${pizza.description} ${pizza.category}`.toLowerCase().includes(query.trim().toLowerCase()));
  const orderedMenu = sortMode === 'price-low' ? [...filteredMenu].sort((a, b) => a.price - b.price) : filteredMenu;
  const cartCount = cart.reduce((sum, line) => sum + line.quantity, 0);
  const clearAttempt = () => { idempotencyKey.current = null; try { sessionStorage.removeItem('pendingPalashCheckout'); } catch {} };
  const toggle = (item, exclusive) => { clearAttempt(); setSelected(current => { const next = exclusive ? Object.fromEntries(Object.entries(current).filter(([id]) => catalog.find(entry => entry._id === id)?.category !== item.category)) : { ...current }; if (current[item._id]) delete next[item._id]; else next[item._id] = true; return next; }); };
  const addToCart = pizza => {
    if (!pizza.available) return;
    clearAttempt(); setCart(current => { const found = current.find(line => line.productId === pizza.id); if (found) return current.map(line => line === found ? { ...line, quantity: Math.min(10, line.quantity + 1) } : line); return [...current, { productId: pizza.id, quantity: 1 }]; });
    setActivePizza(null); setCartOpen(true); setNotice('Added to your bag.');
  };
  const toggleFavorite = productId => setSavedPizzas(current => current.includes(productId) ? current.filter(id => id !== productId) : [...current, productId]);
  const addCustomToCart = () => {
    if (!['base', 'sauce', 'cheese'].every(type => chosen.some(item => item.category === type))) { setNotice('Choose one base, sauce and cheese for your pizza first.'); return; }
    const ids = chosen.map(item => item._id).sort(); clearAttempt();
    setCart(current => { const found = current.find(line => line.productId === 'custom' && line.ingredients.join(',') === ids.join(',')); if (found) return current.map(line => line === found ? { ...line, quantity: Math.min(10, line.quantity + 1) } : line); return [...current, { productId: 'custom', ingredients: ids, quantity: 1 }]; });
    setCartOpen(true); setNotice('Your custom pizza is in the bag.');
  };
  const customize = pizza => { setSelected(Object.fromEntries(pizza.ingredients.map(item => [item.id, true]))); setActivePizza(null); document.getElementById('builder')?.scrollIntoView({ behavior: 'smooth' }); };
  const updateQuantity = (line, quantity) => { clearAttempt(); if (quantity < 1) return removeLine(line); setCart(current => current.map(item => item === line || (item.productId === line.productId && JSON.stringify(item.ingredients || []) === JSON.stringify(line.ingredients || [])) ? { ...item, quantity: Math.min(10, quantity) } : item)); };
  const removeLine = line => { clearAttempt(); setCart(current => current.filter(item => !(item.productId === line.productId && JSON.stringify(item.ingredients || []) === JSON.stringify(line.ingredients || [])))); };
  const changePaymentMethod = method => { clearAttempt(); setPaymentMethodState(method); };

  async function checkout(event) {
    event.preventDefault();
    if (checkoutInFlight.current) return;
    if (!user) { navigate('/login'); return; }
    checkoutInFlight.current = true; setCheckoutBusy(true);
    try {
      const pizzas = cart.map(({ productId, quantity, ingredients }) => ({ productId, quantity, ...(ingredients ? { ingredients } : {}) }));
      const fingerprint = JSON.stringify({ pizzas, paymentMethod });
      let savedAttempt;
      try { savedAttempt = JSON.parse(sessionStorage.getItem('pendingPalashCheckout') || 'null'); } catch { savedAttempt = null; }
      if (savedAttempt?.fingerprint !== fingerprint || !savedAttempt?.key) { savedAttempt = { fingerprint, key: crypto.randomUUID() }; try { sessionStorage.setItem('pendingPalashCheckout', JSON.stringify(savedAttempt)); } catch {} }
      idempotencyKey.current = savedAttempt.key;
      const body = await api('/orders/payment', { method: 'POST', body: JSON.stringify({ pizzas, delivery: Object.fromEntries(new FormData(event.currentTarget)), paymentMethod, idempotencyKey: savedAttempt.key }) });
      setCart([]); clearAttempt(); setCartOpen(false);
      navigate('/orders', { state: { placedOrder: body.order, confirmationMessage: body.message } });
    } catch (error) { setNotice(toApiError(error)); }
    finally { checkoutInFlight.current = false; setCheckoutBusy(false); }
  }

  return <main className="pp-app" id="home">
    <div className="pp-announcement"><span><Sparkles size={14}/> Fresh from our oven, made for your table</span><a href="#menu">Find your favourite <ArrowRight size={14}/></a></div>
    <Header user={user} cartCount={cartCount} onCart={() => setCartOpen(true)} onLogout={onLogout}/>
    <section className="pp-hero"><div className="pp-hero-copy"><span className="pp-kicker"><span/> HAND STRETCHED. FIRE FINISHED.</span><h1>Good food.<br/><em>Better</em> days.</h1><p>Thoughtful ingredients, a little fire, and a pizza worth slowing down for. Find your new favourite.</p><div className="pp-hero-actions"><a href="#menu" className="pp-button pp-button-orange">Explore the menu <ArrowRight size={17}/></a><a href="#builder" className="pp-quiet-link">Build your own <ArrowDown size={15}/></a></div><div className="pp-hero-trust"><span><Clock3 size={15}/> Baked to order</span><i/><span><MapPin size={15}/> Delivery details at checkout</span></div></div><div className="pp-hero-art"><img src="https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=1400&q=90" alt="Fresh pizza with basil and tomato" onError={markImageUnavailable}/><div className="pp-hero-sticker"><Flame size={16}/><span>Made with<br/><b>good stuff</b></span></div><div className="pp-hero-caption"><span>01 / MADE FRESH DAILY</span><b>Palash Pizza</b></div></div><div className="pp-hero-side-note">GOOD DOUGH · GOOD MOOD · GOOD COMPANY</div></section>

    <section className="pp-promise-strip"><span>FRESHLY PREPARED</span><i/><span>INGREDIENTS YOU CHOOSE</span><i/><span>DELIVERED WITH CARE</span><i/><span>ALWAYS A GOOD IDEA</span></section>

    <section className="pp-menu-section" id="menu"><div className="pp-section-head"><div><span className="pp-kicker">THE PALASH MENU</span><h2>A slice for <em>every mood.</em></h2><p>Kitchen favourites, made fresh and ready to make your day.</p></div><div className="pp-menu-toolbar"><label className="pp-search"><Search size={17}/><input aria-label="Search pizzas" placeholder="Search our pizzas" value={query} onChange={event => setQuery(event.target.value)}/>{query && <button onClick={() => setQuery('')} aria-label="Clear search"><X size={15}/></button>}</label><label className="pp-sort"><span>Sort:</span><select value={sortMode} onChange={event => setSortMode(event.target.value)}><option value="featured">Featured</option><option value="price-low">Price: low to high</option></select><ChevronDown size={14}/></label></div></div>
      <div className="pp-category-list" aria-label="Pizza categories">{[...categoryList, ...(savedPizzas.length ? ['Saved'] : [])].map(label => <button key={label} className={category === label ? 'active' : ''} onClick={() => setCategory(label)}>{label}</button>)}</div>
      {loading ? <div className="pp-loading">Warming up the kitchen…</div> : <div className="pp-pizza-grid">{orderedMenu.map(pizza => <PizzaCard key={pizza.id} pizza={pizza} onOpen={setActivePizza} onAdd={addToCart} favorite={savedPizzas.includes(pizza.id)} onFavorite={toggleFavorite}/>)}</div>}
      {!loading && !orderedMenu.length && <div className="pp-empty-menu"><Search/><h3>No pizzas found</h3><p>Try another search or category.</p><button className="text-link" onClick={() => { setQuery(''); setCategory('All pizzas'); }}>Show all pizzas</button></div>}
    </section>

    <section className="pp-feature-band"><div className="pp-feature-image"><img src="https://images.unsplash.com/photo-1571407970349-bc81e7e96d47?auto=format&fit=crop&w=1200&q=85" alt="Pizza topped with fresh vegetables" loading="lazy" onError={markImageUnavailable}/></div><div className="pp-feature-copy"><span className="pp-kicker">A LITTLE MORE YOU</span><h2>Good pizza<br/>starts with <em>your idea.</em></h2><p>Pick your favourite base, sauce, cheese and toppings. We'll take it from there.</p><a href="#builder" className="pp-button pp-button-dark">Build your pizza <ArrowRight size={17}/></a><span className="pp-feature-note">YOUR PIZZA, YOUR WAY · MADE TO ORDER</span></div></section>

    <section className="pp-builder-section" id="builder"><div className="pp-builder-intro"><span className="pp-kicker">THE PIZZA BUILDER</span><h2>Make it<br/><em>personal.</em></h2><p>Choose your foundation and pile on the good stuff.</p></div><div className="pp-builder-card">{loading ? <p>Loading kitchen ingredients…</p> : ['base', 'sauce', 'cheese', 'veggie'].map((type, index) => <div className="pp-ingredient-group" key={type}><h3><span>0{index + 1}</span>{type === 'veggie' ? 'Add your toppings' : `Choose your ${type}`}{type === 'veggie' && <small>SELECT ANY</small>}</h3><div>{(groups[type] || []).map(item => <button type="button" disabled={item.stock < 1} key={item._id} className={selected[item._id] ? 'chosen' : ''} onClick={() => toggle(item, type !== 'veggie')}><span>{item.name}{item.stock < 1 && ' · SOLD OUT'}</span><b>+{formatMoney(item.price)}</b></button>)}</div></div>)}<div className="pp-builder-total"><div><span>YOUR CREATION</span><strong>{formatMoney(builderTotal)}</strong></div><button className="pp-button pp-button-orange" onClick={addCustomToCart}>Add custom pizza <Plus size={16}/></button></div></div></section>

    <section className="pp-story" id="story"><span className="pp-kicker">A TABLE FOR EVERYONE</span><blockquote>Good food makes room for <em>better conversations.</em></blockquote><div className="pp-story-credit"><span className="pp-story-mark">P</span><span><b>From our kitchen to your table</b><small>Palash Pizza · Freetown</small></span></div></section>
    <section className="pp-delivery-banner" id="delivery"><div className="pp-delivery-icon"><MapPin/></div><div><span className="pp-kicker">AT YOUR DOOR, WITH CARE</span><h2>Good things are on their way.</h2><p>Add your delivery address at checkout. We’ll keep your order updates right here.</p></div><Link to={user ? '/orders' : '/register'} className="pp-button pp-button-dark">{user ? 'Track an order' : 'Join the table'} <ArrowRight size={17}/></Link></section>
    <footer className="pp-footer" id="contact"><div className="pp-footer-main"><Link to="/" className="pp-brand"><span className="pp-brand-mark">P</span><span>palash<span>pizza</span></span></Link><p>Freshly made. Happily shared.</p><div className="pp-footer-links"><a href="#menu">Menu</a><a href="#story">Our story</a><Link to="/orders">My orders</Link><Link to="/account">Account</Link><a href="#delivery">Contact & delivery</a></div></div><div className="pp-footer-bottom"><span>© 2026 PALASH PIZZA · MADE WITH CARE IN Freetown</span><span>GOOD FOOD. GOOD COMPANY. GOOD NIGHT.</span></div></footer>
    <ProductDialog pizza={activePizza} onClose={() => setActivePizza(null)} onAdd={addToCart} onCustomize={customize}/>
    <CartDrawer open={cartOpen} cart={cart} menu={menu} inventory={catalog} onClose={() => setCartOpen(false)} onQuantity={updateQuantity} onRemove={removeLine} paymentMethod={paymentMethod} setPaymentMethod={changePaymentMethod} onCheckout={checkout} onDeliveryEdit={clearAttempt} busy={checkoutBusy} user={user}/>
    {notice && <div className="pp-toast" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss">×</button></div>}
    {user?.role !== 'admin' && (
  <CustomerSupportChat user={user} />
)}
  </main>;
}

function AccountPage({ user, onLogout, onUserUpdated }) {
  const [profile, setProfile] = useState({ name: user.name, phone: user.phone || '', preferredPaymentMethod: user.preferredPaymentMethod || 'cash_on_delivery', savedAddresses: user.savedAddresses || [] });
  const [newAddress, setNewAddress] = useState({ label: '', address: '' });
  const [notice, setNotice] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  const update = (key, value) => setProfile(current => ({ ...current, [key]: value }));
  async function save(event) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const response = await api('/auth/profile', { method: 'PATCH', body: JSON.stringify(profile) }); onUserUpdated(response.user); setNotice(response.message); }
    catch (err) { setError(toApiError(err)); }
    finally { setBusy(false); }
  }
  function addAddress() {
    if (!newAddress.label.trim() || newAddress.address.trim().length < 8 || profile.savedAddresses.length >= 5) return;
    update('savedAddresses', [...profile.savedAddresses, { label: newAddress.label.trim(), address: newAddress.address.trim() }]); setNewAddress({ label: '', address: '' });
  }
  return <Shell user={user} onLogout={onLogout}><section className="pp-account-page"><form className="pp-account-card" onSubmit={save}><span className="pp-kicker">YOUR PALASH ACCOUNT</span><div className="pp-account-top"><div className="pp-account-avatar">{user.name?.slice(0, 1).toUpperCase()}</div><div><h1>Good to see you, {user.name}.</h1><p>{user.email}</p></div></div><div className="profile-fields"><label>Your name<input required minLength="2" maxLength="80" value={profile.name} onChange={event => update('name', event.target.value)}/></label><label>Phone number<input required type="tel" pattern="[+0-9][0-9 ().-]{5,19}" placeholder="+232 76 000 000" value={profile.phone} onChange={event => update('phone', event.target.value)}/></label><label>Preferred payment<select value={profile.preferredPaymentMethod} onChange={event => update('preferredPaymentMethod', event.target.value)}><option value="cash_on_delivery">Cash on Delivery</option><option value="simulated_online">Demo online payment</option></select><small>Demo online payment remains simulated; no money is charged.</small></label></div><div className="saved-address-section"><div className="saved-address-heading"><div><b>Saved delivery addresses</b><small>Up to five, stored in your account.</small></div><span>{profile.savedAddresses.length}/5</span></div>{profile.savedAddresses.map((item, index) => <div className="saved-address-row" key={`${item.label}-${index}`}><span><b>{item.label}</b><small>{item.address}</small></span><button type="button" className="text-link" onClick={() => update('savedAddresses', profile.savedAddresses.filter((_, row) => row !== index))}>Remove</button></div>)}<div className="address-editor"><input aria-label="Address label" maxLength="40" placeholder="Label (Home, Work…)" value={newAddress.label} onChange={event => setNewAddress({ ...newAddress, label: event.target.value })}/><textarea aria-label="Saved address" minLength="8" maxLength="300" rows="2" placeholder="Street, area, city" value={newAddress.address} onChange={event => setNewAddress({ ...newAddress, address: event.target.value })}/><button type="button" className="pp-button pp-button-light" disabled={profile.savedAddresses.length >= 5 || newAddress.address.trim().length < 8} onClick={addAddress}>Add address <Plus size={15}/></button></div></div><p className="profile-feedback error" role="alert">{error}</p>{notice && <p className="profile-feedback" role="status">{notice}</p>}<div className="pp-account-actions"><button className="pp-button pp-button-orange" disabled={busy}>{busy ? 'Saving…' : 'Save changes'} <Check size={16}/></button><Link className="pp-button pp-button-light" to="/orders">My orders <ArrowRight size={16}/></Link><Link className="profile-reset" to="/forgot-password">Change password</Link><button type="button" className="profile-logout" onClick={onLogout}>Sign out</button></div></form></section></Shell>;
}

export default function App() {
  const [user, setUser] = useState(null); const [ready, setReady] = useState(false);
  useEffect(() => { window.sessionStorage.removeItem('pizzaToken'); let active = true; api('/auth/me').then(result => { if (active) setUser(result.user); }).catch(() => { if (active) setUser(null); }).finally(() => { if (active) setReady(true); }); return () => { active = false; }; }, []);
  useEffect(() => {
    const expireSession = () => {
      setUser(null);
      setReady(true);
      api('/auth/logout', { method: 'POST' }).catch(() => {});
    };
    window.addEventListener('palash:session-expired', expireSession);
    return () => window.removeEventListener('palash:session-expired', expireSession);
  }, []);
  async function logout() { setUser(null); try { await api('/auth/logout', { method: 'POST' }); } catch {} }
  return <BrowserRouter><Routes>
    <Route path="/" element={<Storefront user={user} onLogout={logout}/>}/>
    <Route path="/login" element={user ? <Navigate to="/" replace/> : <LoginPage onLogin={setUser}/>}/>
    <Route path="/register" element={<RegisterPage/>}/>
    <Route path="/verify-email/:token" element={<VerifyPage/>}/>
    <Route path="/resend-verification" element={<ResendVerificationPage/>}/>
    <Route path="/forgot-password" element={<ForgotPasswordPage/>}/>
    <Route path="/reset-password/:token" element={<ResetPasswordPage/>}/>
    <Route path="/account" element={<RequireUser user={user} ready={ready}><AccountPage user={user} onLogout={logout} onUserUpdated={setUser}/></RequireUser>}/>
    <Route path="/orders" element={<RequireUser user={user} ready={ready}><OrdersPage user={user} onLogout={logout}/></RequireUser>}/>
    <Route path="/admin" element={<RequireUser user={user} ready={ready} admin><AdminPage user={user} onLogout={logout}/></RequireUser>}/>
    <Route path="*" element={<Navigate to="/" replace/>}/>
  </Routes></BrowserRouter>;
}
