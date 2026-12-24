import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  ShoppingBag,
  Pizza,
  Users,
  Truck,
  Boxes,
  ChartNoAxesCombined,
  MapPin,
  RefreshCw,
  ArrowUpRight,
  Clock3,
  CircleDollarSign,
  Menu,
  X,
  LockKeyhole,
  Eye,
  EyeOff,
  MessageCircle
} from 'lucide-react';
import { api, toApiError } from '../api';
import SupportChat from './SupportChat';
import { formatMoney } from '../currency';
import { Shell, Feedback } from './shared';
import '../pages.css';
import '../admin.css';

const orderSteps = ['received', 'in_kitchen', 'sent_to_delivery', 'delivered'];

const orderLabels = {
  received: 'Order Received',
  in_kitchen: 'In Kitchen',
  sent_to_delivery: 'Sent to Delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  pending: 'Payment Pending',
  paid: 'Paid',
  cod_due: 'Cash on Delivery',
  demo_paid: 'Demo Payment',
  failed: 'Payment Failed'
};

const kitchenEligible = order =>
  order.status !== 'cancelled' &&
  ['paid', 'cod_due', 'demo_paid'].includes(order.paymentStatus);

const navigation = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'menu', label: 'Menu', icon: Pizza },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'delivery', label: 'Delivery', icon: Truck },
  { id: 'inventory', label: 'Inventory', icon: Boxes },
  { id: 'support', label: 'Support Chat', icon: MessageCircle },
  { id: 'analytics', label: 'Analytics', icon: ChartNoAxesCombined },
  { id: 'security', label: 'Security', icon: LockKeyhole }
];

const money = value => formatMoney(Number(value || 0));

function getDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function StatCard({ title, value, subtitle, icon: Icon, onClick }) {
  return (
    <article
      className={`dash-stat${onClick ? ' dash-stat-clickable' : ''}`}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      } : undefined}
    >
      <div className="dash-stat-top">
        <span>{title}</span>
        <i><Icon size={19}/></i>
      </div>
      <strong>{value}</strong>
      <small>{subtitle}</small>
    </article>
  );
}
function SalesChart({ orders }) {
  const days = useMemo(() => {
    const result = [];
    const today = new Date();

    for (let index = 6; index >= 0; index--) {
      const date = new Date(today);
      date.setDate(today.getDate() - index);
      const key = getDateKey(date);

      const total = orders
        .filter(order => order.createdAt && getDateKey(new Date(order.createdAt)) === key)
        .reduce((sum, order) => sum + Number(order.total || 0), 0);

      result.push({
        label: date.toLocaleDateString(undefined, { weekday: 'short' }),
        total
      });
    }

    return result;
  }, [orders]);

  const maximum = Math.max(...days.map(day => day.total), 1);

  return (
    <div className="dash-chart">
      <div className="dash-chart-bars">
        {days.map(day => (
          <div className="dash-chart-column" key={day.label}>
            <div className="dash-chart-track">
              <div
                className="dash-chart-bar"
                style={{ height: `${Math.max((day.total / maximum) * 100, day.total ? 5 : 0)}%` }}
                title={money(day.total)}
              />
            </div>
            <span>{day.label}</span>
          </div>
        ))}
      </div>
      {!orders.length && <p className="dash-chart-empty">No order data available yet.</p>}
    </div>
  );
}

function RecentOrders({ orders, onAdvance }) {
  return (
    <div className="dash-table-wrap">
      <table className="dash-table">
        <thead>
          <tr>
            <th>Order</th>
            <th>Customer</th>
            <th>Amount</th>
            <th>Payment</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>
        <tbody>
          {orders.slice(0, 6).map(order => {
            const next = orderSteps[orderSteps.indexOf(order.status) + 1];

            return (
              <tr key={order._id}>
                <td>#{order._id.slice(-7).toUpperCase()}</td>
                <td>{order.user?.name || 'Customer'}</td>
                <td>{money(order.total)}</td>
                <td>{order.paymentMethod === 'cash_on_delivery' ? 'COD' : 'Demo'}</td>
                <td><span className={`dash-status ${order.status}`}>{orderLabels[order.status]}</span></td>
                <td>
                  {next ? (
                    <button className="dash-action" onClick={() => onAdvance(order)}>
                      Advance
                    </button>
                  ) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!orders.length && <p className="dash-empty">No orders to display yet.</p>}
    </div>
  );
}

function MenuManager({ menu, inventory, refresh, setNotice, setError }) {
  const emptyForm = {
    name: '',
    category: 'Classic',
    badge: '',
    description: '',
    image: '',
    ingredients: []
  };

  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const selectedIngredients = inventory.filter(item =>
    form.ingredients.includes(String(item._id))
  );

  const calculatedPrice = selectedIngredients.reduce(
    (total, item) => total + Number(item.price || 0),
    0
  );

  function toggleIngredient(id) {
    setForm(current => ({
      ...current,
      ingredients: current.ingredients.includes(String(id))
        ? current.ingredients.filter(value => value !== String(id))
        : [...current.ingredients, String(id)]
    }));
  }

  function startEditing(pizza) {
    setEditingId(pizza._id);

    setForm({
      name: pizza.name,
      category: pizza.category,
      badge: pizza.badge || '',
      description: pizza.description,
      image: pizza.image,
      ingredients: pizza.ingredients.map(item => String(item.id))
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function cancelEditing() {
    setEditingId(null);
    setForm(emptyForm);
  }

  async function savePizza(event) {
    event.preventDefault();

    setSaving(true);
    setError('');
    setNotice('');

    try {
      const endpoint = editingId
        ? `/menu/${editingId}`
        : '/menu';

      const result = await api(endpoint, {
        method: editingId ? 'PUT' : 'POST',
        body: JSON.stringify(form)
      });

      setNotice(result.message || 'Pizza saved successfully.');

      cancelEditing();
      await refresh();
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setSaving(false);
    }
  }

  async function toggleAvailability(pizza) {
    setError('');
    setNotice('');

    try {
      const result = await api(
        `/menu/${pizza._id}/availability`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            isAvailable: !pizza.isAvailable
          })
        }
      );

      setNotice(result.message || 'Availability updated.');
      await refresh();
    } catch (err) {
      setError(toApiError(err));
    }
  }

  async function removePizza(pizza) {
    const confirmed = window.confirm(
      `Delete "${pizza.name}" from your menu? This cannot be undone.`
    );

    if (!confirmed) return;

    setError('');
    setNotice('');

    try {
      const result = await api(`/menu/${pizza._id}`, {
        method: 'DELETE'
      });

      if (editingId === pizza._id) {
        cancelEditing();
      }

      setNotice(result.message || 'Pizza deleted.');
      await refresh();
    } catch (err) {
      setError(toApiError(err));
    }
  }

  return (
    <div className="pizza-manager">

      <section className="dash-panel pizza-form-panel">
        <div className="dash-panel-heading">
          <div>
            <span className="dash-kicker">PRODUCT CATALOG</span>
            <h3>{editingId ? 'Edit pizza' : 'Add a new pizza'}</h3>
          </div>
          {editingId && (
            <button
              type="button"
              className="dash-text-action"
              onClick={cancelEditing}
            >
              Cancel editing
            </button>
          )}
        </div>

        <form className="pizza-management-form" onSubmit={savePizza}>

          <label>
            Pizza name
            <input
              required
              minLength="2"
              maxLength="80"
              value={form.name}
              onChange={event =>
                setForm({ ...form, name: event.target.value })
              }
              placeholder="e.g. Chicken Supreme"
            />
          </label>

          <label>
            Category
            <input
              required
              maxLength="40"
              value={form.category}
              onChange={event =>
                setForm({ ...form, category: event.target.value })
              }
              placeholder="e.g. Classic"
            />
          </label>

          <label>
            Badge (optional)
            <input
              maxLength="40"
              value={form.badge}
              onChange={event =>
                setForm({ ...form, badge: event.target.value })
              }
              placeholder="e.g. BEST SELLER"
            />
          </label>

          <label className="pizza-form-wide">
            Description
            <textarea
              required
              maxLength="500"
              value={form.description}
              onChange={event =>
                setForm({ ...form, description: event.target.value })
              }
              placeholder="Describe your pizza..."
              rows="3"
            />
          </label>

          <label className="pizza-form-wide">
            Image URL (HTTPS required)
            <input
              required
              type="url"
              value={form.image}
              onChange={event =>
                setForm({ ...form, image: event.target.value })
              }
              placeholder="https://example.com/pizza.jpg"
            />
          </label>

          <div className="pizza-form-wide">
            <div className="pizza-ingredient-heading">
              <strong>Select ingredients</strong>
              <span>{form.ingredients.length} selected</span>
            </div>

            <p className="pizza-form-help">
              Select exactly one base, one sauce and one cheese.
              You can add additional vegetables.
            </p>

            {['base', 'sauce', 'cheese', 'veggie'].map(category => {
              const items = inventory.filter(
                item => item.category === category
              );

              return (
                <div className="pizza-ingredient-group" key={category}>
                  <h4>{category}</h4>

                  {items.length ? (
                    <div className="pizza-ingredient-options">
                      {items.map(item => (
                        <label key={item._id}>
                          <input
                            type="checkbox"
                            checked={form.ingredients.includes(String(item._id))}
                            onChange={() => toggleIngredient(item._id)}
                          />
                          <span>{item.name}</span>
                          <small>
                            {money(item.price)} · Stock: {item.stock}
                          </small>
                        </label>
                      ))}
                    </div>
                  ) : (
                    <p className="pizza-form-help">
                      No {category} ingredients found.
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="pizza-price-preview pizza-form-wide">
            <span>Calculated pizza price</span>
            <strong>{money(calculatedPrice)}</strong>
            <small>Based on the selected ingredients.</small>
          </div>

          <div className="pizza-form-actions pizza-form-wide">
            <button
              type="submit"
              className="dash-primary-button"
              disabled={saving}
            >
              {saving
                ? 'Saving...'
                : editingId
                  ? 'Update pizza'
                  : 'Create pizza'}
            </button>

            {editingId && (
              <button
                type="button"
                className="pizza-cancel-button"
                onClick={cancelEditing}
              >
                Cancel
              </button>
            )}
          </div>

        </form>
      </section>

      <div className="dash-section-intro">
        <div>
          <span className="dash-kicker">YOUR PRODUCTS</span>
          <h3>Manage existing pizzas</h3>
        </div>
        <span>{menu.length} pizzas</span>
      </div>

      <div className="dash-menu-grid">
        {menu.map(pizza => (
          <article className="dash-menu-card" key={pizza._id}>

            {pizza.image && (
              <img src={pizza.image} alt={pizza.name}/>
            )}

            <div>
              <span className="dash-kicker">
                {pizza.category}
              </span>

              <h3>{pizza.name}</h3>

              <strong>{money(pizza.price)}</strong>

              <span className={
                pizza.available
                  ? 'dash-available'
                  : 'dash-unavailable'
              }>
                {pizza.available
                  ? 'Available'
                  : pizza.isAvailable
                    ? 'Out of stock'
                    : 'Disabled'}
              </span>

              <div className="pizza-card-actions">
                <button
                  type="button"
                  onClick={() => startEditing(pizza)}
                >
                  Edit
                </button>

                <button
                  type="button"
                  onClick={() => toggleAvailability(pizza)}
                >
                  {pizza.isAvailable ? 'Disable' : 'Enable'}
                </button>

                <button
                  type="button"
                  className="pizza-delete-button"
                  onClick={() => removePizza(pizza)}
                >
                  Delete
                </button>
              </div>
            </div>
          </article>
        ))}

        {!menu.length && (
          <p className="dash-empty">
            No pizzas have been created yet.
          </p>
        )}
      </div>

    </div>
  );
}

export function OrdersPage({ user, onLogout }) {
  const location = useLocation();
  const [orders, setOrders] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  async function cancelOrder(order) {
    const confirmed = window.confirm(
      `Are you sure you want to cancel order #${order._id.slice(-7).toUpperCase()}? This action cannot be undone.`
    );

    if (!confirmed) return;

    try {
      setError('');

      await api(`/orders/${order._id}/cancel`, {
        method: 'PATCH',
        body: JSON.stringify({})
      });

      const updatedOrders = await api('/orders');
      setOrders(updatedOrders);
    } catch (err) {
      setError(toApiError(err));
    }
  }
  useEffect(() => {
    let active = true;

    const refresh = () => api('/orders')
      .then(result => {
        if (active) {
          setOrders(result);
          setError('');
        }
      })
      .catch(err => {
        if (active) setError(toApiError(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    refresh();
    const timer = setInterval(refresh, 7000);

    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <Shell user={user} onLogout={onLogout}>
      <section className="dashboard-page">
        <div className="section-heading">
          <div>
            <span className="eyebrow">YOUR PALASH PIZZA UPDATES</span>
            <h2>My orders<span>.</span></h2>
          </div>
          <Link className="button dark" to="/#menu">Browse menu <span>↗</span></Link>
        </div>

        <Feedback message={error} error/>

        {location.state?.placedOrder && (
          <div className="order-confirmation">
            <span className="confirmation-icon">✓</span>
            <div>
              <span className="eyebrow">ORDER PLACED</span>
              <h3>Your pizza is on its way to the kitchen.</h3>
              <p>Order {location.state.placedOrder._id.slice(-7).toUpperCase()} · {location.state.confirmationMessage}</p>
            </div>
            <Link className="button dark compact" to={`#order-${location.state.placedOrder._id}`}>View order ↓</Link>
            <Link className="confirmation-continue" to="/">Continue shopping</Link>
          </div>
        )}

        {loading ? <p>Finding your orders…</p> : !orders.length ? (
          <div className="empty-state">
            <h3>No orders yet.</h3>
            <p>Your next favorite is one good pizza away.</p>
            <Link to="/#menu">Browse pizzas →</Link>
          </div>
        ) : (
          <div className="order-list">
            {orders.map(order => (
              <article className="order-card" id={`order-${order._id}`} key={order._id}>
                <div className="order-card-heading">
                  <div>
                    <span className="eyebrow">ORDER · {order._id.slice(-7).toUpperCase()}</span>
                    <h3>{new Date(order.createdAt).toLocaleString()}</h3>
                  </div>
                  <strong>{money(order.total)}</strong>
                </div>

                <div className="order-lines">
                  {order.items.map((item, index) => (
                    <span key={`${item.productId || item.ingredient || item.name}-${index}`}>
                      {item.name}{item.quantity > 1 ? ` × ${item.quantity}` : ''}
                    </span>
                  ))}
                </div>

                {order.delivery?.address && (
                  <p className="order-delivery-address">
                    <MapPin size={14}/>{order.delivery.address} · {order.delivery.phone}
                  </p>
                )}

                {kitchenEligible(order) ? (
                  <div className="tracking-steps">
                    {orderSteps.map((step, index) => (
                      <div className={`tracking-step ${orderSteps.indexOf(order.status) >= index ? 'complete' : ''}`} key={step}>
                        <i>{orderSteps.indexOf(order.status) > index ? '✓' : index + 1}</i>
                        <span>{orderLabels[step]}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="unpaid-note">This order is not in the kitchen queue yet.</p>
                )}

                <span className={`payment-pill ${order.paymentStatus}`}>
                  {orderLabels[order.paymentStatus] || order.paymentStatus}
                </span>
                {order.status === 'received' && (
  <button
    type="button"
    className="button dark compact"
    onClick={() => cancelOrder(order)}
  >
    Cancel order
  </button>
)}

                {order.paymentMethod === 'simulated_online' && (
                  <p className="demo-payment-note">Demonstration only. No real payment was processed.</p>
                )}
              </article>
            ))}
          </div>
        )}

        <p className="polling-note">Order status refreshes automatically every few seconds.</p>
      </section>
    </Shell>
  );
}

export function AdminPage({ user, onLogout }) {
  const [section, setSection] = useState('overview');
  const [orders, setOrders] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [menu, setMenu] = useState([]);
  const [supportStats, setSupportStats] = useState({
  totalConversations: 0,
  openConversations: 0,
  closedConversations: 0,
  unreadConversations: 0,
  unreadMessages: 0
});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [mobileMenu, setMobileMenu] = useState(false);

  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  const [changingPassword, setChangingPassword] = useState(false);

  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false
  });

  // SECURITY ACTIVITY STATES
  const [securityLogs, setSecurityLogs] = useState([]);
  const [securityLogsLoading, setSecurityLogsLoading] = useState(false);
  const [securityLogsError, setSecurityLogsError] = useState('');
  const [securityStatistics, setSecurityStatistics] = useState(null);
  // SECURITY FILTER STATES
const [securityFilters, setSecurityFilters] = useState({
  event: 'ALL',
  outcome: 'ALL',
  range: 'ALL',
  search: ''
});

  const [securityPagination, setSecurityPagination] = useState({
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 0
  });
  const [lastUpdated, setLastUpdated] = useState(null);

  async function refresh() {
  try {
    const [nextOrders, nextInventory, nextMenu, nextSupportStats] =
      await Promise.all([
        api('/orders'),
        api('/inventory'),
        api('/menu/manage'),
        api('/support/admin/statistics')
      ]);

    setOrders(nextOrders);
    setInventory(nextInventory);
    setMenu(nextMenu);
    setSupportStats(nextSupportStats);
    setError('');
    setLastUpdated(new Date());
  } catch (err) {
    setError(toApiError(err));
  } finally {
    setLoading(false);
  }
}

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, 10000);
    return () => clearInterval(timer);
  }, []);

  async function advance(order) {
    const next = orderSteps[orderSteps.indexOf(order.status) + 1];
    if (!next) return;

    try {
      await api(`/orders/${order._id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next })
      });
      setNotice(`Order advanced to ${orderLabels[next]}.`);
      await refresh();
    } catch (err) {
      setError(toApiError(err));
    }
  }

  async function restock(item, event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);

    try {
      await api(`/inventory/${item._id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          stock: Number(form.get('stock')),
          threshold: Number(form.get('threshold'))
        })
      });

      setNotice(`${item.name} inventory updated.`);
      await refresh();
    } catch (err) {
      setError(toApiError(err));
    }
  }

  const kitchenOrders = orders.filter(kitchenEligible);
  const paymentAttempts = orders.filter(order => ['pending', 'failed'].includes(order.paymentStatus));
  const pendingOrders = kitchenOrders.filter(order => order.status !== 'delivered');
  const deliveredOrders = kitchenOrders.filter(order => order.status === 'delivered');
  const codDue = kitchenOrders.filter(order => order.paymentStatus === 'cod_due');
  const lowStock = inventory.filter(item => item.stock < item.threshold);

  const totalOrderValue = kitchenOrders.reduce((sum, order) => sum + Number(order.total || 0), 0);
  const codValue = codDue.reduce((sum, order) => sum + Number(order.total || 0), 0);

  const customers = useMemo(() => {
    const unique = new Map();

    orders.forEach(order => {
      if (order.user?._id) {
        unique.set(String(order.user._id), order.user);
      }
    });

    return [...unique.values()];
  }, [orders]);

  const popularItems = useMemo(() => {
    const counts = new Map();

    kitchenOrders.forEach(order => {
      order.items.forEach(item => {
        counts.set(item.name, (counts.get(item.name) || 0) + Number(item.quantity || 1));
      });
    });

    return [...counts.entries()]
      .map(([name, quantity]) => ({ name, quantity }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);
  }, [kitchenOrders]);

  const activeSection = navigation.find(item => item.id === section)?.label || 'Overview';

  function SidebarContent() {
    return (
      <>
        <div className="dash-brand">
          <span className="dash-brand-mark">P</span>
          <div><strong>PALASH</strong><small>PIZZA ADMIN</small></div>
        </div>

        <div className="dash-side-label">WORKSPACE</div>

        <nav className="dash-sidebar-nav">
          {navigation.map(item => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                className={section === item.id ? 'active' : ''}
                onClick={() => {
                  setSection(item.id);
                  setMobileMenu(false);
                }}
              >
                <Icon size={18}/>
                <span>{item.label}</span>
                {item.id === 'orders' && <b>{pendingOrders.length}</b>}
              </button>
            );
          })}
        </nav>

        <div className="dash-sidebar-bottom">
          <span className="dash-online-dot"/> System operational
          <Link to="/">View storefront ↗</Link>
        </div>
      </>
    );
  }

  function renderOverview() {
    return (
      <>
        <div className="dash-stats-grid">
  <StatCard
    title="Order value"
    value={money(totalOrderValue)}
    subtitle="Value of accepted orders"
    icon={CircleDollarSign}
  />

  <StatCard
    title="Total orders"
    value={orders.length}
    subtitle="Latest 100 recorded orders"
    icon={ShoppingBag}
  />

  <StatCard
    title="Active orders"
    value={pendingOrders.length}
    subtitle="Orders not yet delivered"
    icon={Clock3}
  />

  <StatCard
    title="Customers"
    value={customers.length}
    subtitle="Customers in recent orders"
    icon={Users}
  />

  <StatCard
    title="Support conversations"
    value={supportStats.totalConversations}
    subtitle={`${supportStats.openConversations} open · ${supportStats.closedConversations} closed`}
    icon={MessageCircle}
    onClick={() => setSection('support')}
  />

  <StatCard
    title="Unread conversations"
    value={supportStats.unreadConversations}
    subtitle={`${supportStats.unreadMessages} unread customer messages`}
    icon={MessageCircle}
    onClick={() => setSection('support')}
  />
</div>

        <div className="dash-main-grid">
          <section className="dash-panel dash-sales-panel">
            <div className="dash-panel-heading">
              <div><span className="dash-kicker">PERFORMANCE</span><h3>Order activity</h3></div>
              <span className="dash-period">Last 7 days</span>
            </div>
            <SalesChart orders={kitchenOrders}/>
            <div className="dash-chart-foot">
              <span>COD due: <strong>{money(codValue)}</strong></span>
              <span>Delivered: <strong>{deliveredOrders.length}</strong></span>
            </div>
          </section>

          <section className="dash-panel">
            <div className="dash-panel-heading">
              <div><span className="dash-kicker">MENU INSIGHTS</span><h3>Popular pizzas</h3></div>
              <Pizza size={20}/>
            </div>
            {popularItems.length ? (
              <div className="dash-popular-list">
                {popularItems.map((item, index) => (
                  <div className="dash-popular-item" key={item.name}>
                    <span className="dash-popular-number">0{index + 1}</span>
                    <strong>{item.name}</strong>
                    <small>{item.quantity} sold</small>
                  </div>
                ))}
              </div>
            ) : <p className="dash-empty">Popular items will appear when orders arrive.</p>}
          </section>
        </div>

        <section className="dash-panel dash-recent-panel">
          <div className="dash-panel-heading">
            <div><span className="dash-kicker">LATEST ACTIVITY</span><h3>Recent orders</h3></div>
            <button className="dash-text-action" onClick={() => setSection('orders')}>View all <ArrowUpRight size={15}/></button>
          </div>
          <RecentOrders orders={kitchenOrders} onAdvance={advance}/>
        </section>
      </>
    );
  }

  function renderOrders() {
    return (
      <>
        <div className="dash-section-intro">
          <div><span className="dash-kicker">KITCHEN MANAGEMENT</span><h3>Order management</h3></div>
          <span>{kitchenOrders.length} accepted orders</span>
        </div>

        <div className="dash-order-list">
          {kitchenOrders.map(order => (
            <article className="dash-order-card" key={order._id}>
              <div className="dash-order-top">
                <div>
                  <span className="dash-kicker">{order.user?.name || 'Customer'} · {order.user?.email}</span>
                  <h3>#{order._id.slice(-7).toUpperCase()}</h3>
                  <small>{new Date(order.createdAt).toLocaleString()}</small>
                </div>
                <strong>{money(order.total)}</strong>
              </div>

              <div className="dash-order-items">
                {order.items.map((item, index) => (
                  <span key={`${item.productId || item.name}-${index}`}>
                    {item.name}{item.quantity > 1 ? ` × ${item.quantity}` : ''}
                  </span>
                ))}
              </div>

              {order.delivery?.address && (
                <p className="dash-delivery-info">
                  <MapPin size={15}/> {order.delivery.name} · {order.delivery.phone} · {order.delivery.address}
                </p>
              )}

              {order.delivery?.instructions && <p className="dash-delivery-info">Note: {order.delivery.instructions}</p>}

              <div className="dash-order-bottom">
                <div>
                  <span className={`dash-status ${order.status}`}>{orderLabels[order.status]}</span>
                  <span className="dash-payment-label">{orderLabels[order.paymentStatus]}</span>
                </div>
                {order.status !== 'delivered' && (
                  <button className="dash-primary-button" onClick={() => advance(order)}>
                    Advance status →
                  </button>
                )}
              </div>
            </article>
          ))}

          {!kitchenOrders.length && <p className="dash-empty">No accepted orders yet.</p>}
        </div>

        {paymentAttempts.length > 0 && (
          <section className="dash-panel dash-payment-review">
            <div className="dash-panel-heading">
              <div><span className="dash-kicker">PAYMENT REVIEW</span><h3>Orders not in kitchen</h3></div>
            </div>
            {paymentAttempts.map(order => (
              <div className="dash-review-row" key={order._id}>
                <span>#{order._id.slice(-7).toUpperCase()} · {order.user?.email}</span>
                <span className={`payment-pill ${order.paymentStatus}`}>{orderLabels[order.paymentStatus]}</span>
              </div>
            ))}
          </section>
        )}
      </>
    );
  }

  function renderMenu() {
  return (
    <MenuManager
      menu={menu}
      inventory={inventory}
      refresh={refresh}
      setNotice={setNotice}
      setError={setError}
    />
  );
}
  function renderCustomers() {
    return (
      <>
        <div className="dash-section-intro">
          <div><span className="dash-kicker">CUSTOMER ACTIVITY</span><h3>Recent customers</h3></div>
          <span>{customers.length} unique customers</span>
        </div>

        <div className="dash-customer-list">
          {customers.map(customer => (
            <article key={customer._id}>
              <div className="dash-avatar">{(customer.name || 'C').charAt(0).toUpperCase()}</div>
              <div><strong>{customer.name}</strong><span>{customer.email}</span></div>
            </article>
          ))}
          {!customers.length && <p className="dash-empty">Customer information will appear when orders are placed.</p>}
        </div>
        <p className="dash-note">This list includes customers associated with the latest 100 orders, not every registered account.</p>
      </>
    );
  }

  function renderDelivery() {
    const deliveryOrders = kitchenOrders.filter(order => ['sent_to_delivery', 'delivered'].includes(order.status));

    return (
      <>
        <div className="dash-section-intro">
          <div><span className="dash-kicker">FULFILMENT</span><h3>Delivery management</h3></div>
          <span>{deliveryOrders.length} delivery-stage orders</span>
        </div>

        <div className="dash-order-list">
          {deliveryOrders.map(order => (
            <article className="dash-order-card" key={order._id}>
              <div className="dash-order-top">
                <div><span className="dash-kicker">DELIVERY ORDER</span><h3>#{order._id.slice(-7).toUpperCase()}</h3></div>
                <strong>{money(order.total)}</strong>
              </div>
              <p className="dash-delivery-info"><MapPin size={15}/> {order.delivery?.name || order.user?.name} · {order.delivery?.phone || 'No phone provided'} · {order.delivery?.address || 'No address provided'}</p>
              <div className="dash-order-bottom">
                <span className={`dash-status ${order.status}`}>{orderLabels[order.status]}</span>
                {order.status !== 'delivered' && (
                  <button className="dash-primary-button" onClick={() => advance(order)}>Mark delivered →</button>
                )}
              </div>
            </article>
          ))}
          {!deliveryOrders.length && <p className="dash-empty">No orders have reached the delivery stage yet.</p>}
        </div>
      </>
    );
  }

  function renderInventory() {
    return (
      <>
        <div className="dash-section-intro">
          <div><span className="dash-kicker">KITCHEN SUPPLIES</span><h3>Inventory control</h3></div>
          <span>{lowStock.length} low-stock ingredients</span>
        </div>

        <div className="dash-inventory-list">
          {inventory.map(item => (
            <article className={`dash-inventory-card ${item.stock < item.threshold ? 'low' : ''}`} key={item._id}>
              <div className="dash-inventory-name">
                <span className="dash-kicker">{item.category.toUpperCase()}</span>
                <h3>{item.name}</h3>
                <p>{item.stock < item.threshold ? 'Below restock threshold' : 'Stock healthy'} · {money(item.price)} each</p>
              </div>
              <form onSubmit={event => restock(item, event)}>
                <label>Stock<input type="number" min="0" max="100000" name="stock" defaultValue={item.stock} required/></label>
                <label>Alert below<input type="number" min="0" max="100000" name="threshold" defaultValue={item.threshold} required/></label>
                <button className="dash-primary-button">Save changes</button>
              </form>
            </article>
          ))}
          {!inventory.length && <p className="dash-empty">No inventory records found.</p>}
        </div>
      </>
    );
  }
   async function handlePasswordChange(event) {
  event.preventDefault();

  setError('');
  setNotice('');

  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    setError('New passwords do not match.');
    return;
  }

  setChangingPassword(true);

  try {
    const result = await api('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(passwordForm)
    });

    setPasswordForm({
      currentPassword: '',
      newPassword: '',
      confirmPassword: ''
    });

    setNotice(result.message);

    setTimeout(() => {
      onLogout();
    }, 1500);

  } catch (err) {
    setError(toApiError(err));
  } finally {
    setChangingPassword(false);
  }
}

async function loadSecurityLogs(page = 1, filters = securityFilters) {
  setSecurityLogsLoading(true);
  setSecurityLogsError('');

  try {
    const params = new URLSearchParams({
      page: String(page),
      event: filters.event,
      outcome: filters.outcome,
      range: filters.range,
      search: filters.search
    });

    const result = await api(`/security/logs?${params.toString()}`);

    setSecurityLogs(result.logs || []);
    setSecurityStatistics(result.statistics || null);
    setSecurityPagination(result.pagination);

  } catch (err) {
    setSecurityLogsError(toApiError(err));
  } finally {
    setSecurityLogsLoading(false);
  }
}
useEffect(() => {
  if (section === 'security') {
    console.log('[SECURITY TEST] Loading security records...');
    loadSecurityLogs(1);
  }
}, [section]);

function renderSecurity() {
  const statistics = securityStatistics || {
    total: securityPagination.total,
    loginSuccess: 0,
    loginFailed: 0,
    passwordSuccess: 0,
    passwordFailed: 0
  };

  return (
    <div className="dash-security-container">

      {/* PASSWORD CHANGE PANEL */}
      <section className="dash-panel dash-security-panel">
        <div className="dash-panel-heading">
          <div>
            <span className="dash-kicker">ACCOUNT PROTECTION</span>
            <h3>Change administrator password</h3>
          </div>
          <LockKeyhole size={24} />
        </div>

        <p className="dash-security-description">
          Keep your administrator account secure. Verify your current
          password before setting a new one.
        </p>

        <form className="dash-security-form" onSubmit={handlePasswordChange}>
          <label>
            Current password
            <div className="dash-password-input">
              <input
                type={showPasswords.current ? 'text' : 'password'}
                autoComplete="current-password"
                value={passwordForm.currentPassword}
                onChange={event =>
                  setPasswordForm({
                    ...passwordForm,
                    currentPassword: event.target.value
                  })
                }
                required
              />
              <button
                type="button"
                onClick={() =>
                  setShowPasswords(prev => ({
                    ...prev,
                    current: !prev.current
                  }))
                }
                aria-label={showPasswords.current ? 'Hide password' : 'Show password'}
              >
                {showPasswords.current ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          <label>
            New password
            <div className="dash-password-input">
              <input
                type={showPasswords.new ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                value={passwordForm.newPassword}
                onChange={event =>
                  setPasswordForm({
                    ...passwordForm,
                    newPassword: event.target.value
                  })
                }
                required
              />
              <button
                type="button"
                onClick={() =>
                  setShowPasswords(prev => ({
                    ...prev,
                    new: !prev.new
                  }))
                }
                aria-label={showPasswords.new ? 'Hide password' : 'Show password'}
              >
                {showPasswords.new ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          <label>
            Confirm new password
            <div className="dash-password-input">
              <input
                type={showPasswords.confirm ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                value={passwordForm.confirmPassword}
                onChange={event =>
                  setPasswordForm({
                    ...passwordForm,
                    confirmPassword: event.target.value
                  })
                }
                required
              />
              <button
                type="button"
                onClick={() =>
                  setShowPasswords(prev => ({
                    ...prev,
                    confirm: !prev.confirm
                  }))
                }
                aria-label={showPasswords.confirm ? 'Hide password' : 'Show password'}
              >
                {showPasswords.confirm ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          <div className="dash-security-hint">
            Your new password must contain at least 12 characters.
          </div>

          <button
            type="submit"
            className="dash-security-submit"
            disabled={changingPassword}
          >
            {changingPassword ? 'Updating password...' : 'Update password'}
          </button>
        </form>

        <div className="dash-security-warning">
          <LockKeyhole size={18} />
          <p>
            After changing your password, you will be signed out
            and required to log in again.
          </p>
        </div>
      </section>

      {/* SECURITY ACTIVITY PANEL */}
      <section className="dash-panel dash-activity-panel">

        <div className="dash-panel-heading">
          <div>
            <span className="dash-kicker">SECURITY MONITORING</span>
            <h3>Security Activity</h3>
          </div>

          <button
            type="button"
            className="dash-security-refresh"
            onClick={() => loadSecurityLogs(securityPagination.page)}
            disabled={securityLogsLoading}
          >
            <RefreshCw
              size={16}
              className={securityLogsLoading ? 'dash-spinning' : ''}
            />
            Refresh
          </button>
        </div>

        <p className="dash-security-description">
  Monitor successful logins, failed login attempts and password changes.
</p>

{/* SECURITY FILTERS */}
<form
  className="dash-security-filters"
  onSubmit={event => {
    event.preventDefault();
    loadSecurityLogs(1, securityFilters);
  }}
>
  <label>
    Event Type
    <select
      value={securityFilters.event}
      onChange={event => {
        const updated = {
          ...securityFilters,
          event: event.target.value
        };
        setSecurityFilters(updated);
        loadSecurityLogs(1, updated);
      }}
    >
      <option value="ALL">All Events</option>
      <option value="LOGIN_SUCCESS">Successful Login</option>
      <option value="LOGIN_FAILED">Failed Login</option>
      <option value="PASSWORD_CHANGE_SUCCESS">Successful Password Change</option>
      <option value="PASSWORD_CHANGE_FAILED">Failed Password Change</option>
    </select>
  </label>

  <label>
    Outcome
    <select
      value={securityFilters.outcome}
      onChange={event => {
        const updated = {
          ...securityFilters,
          outcome: event.target.value
        };
        setSecurityFilters(updated);
        loadSecurityLogs(1, updated);
      }}
    >
      <option value="ALL">All Outcomes</option>
      <option value="SUCCESS">Success</option>
      <option value="FAILURE">Failure</option>
    </select>
  </label>

  <label>
    Date Range
    <select
      value={securityFilters.range}
      onChange={event => {
        const updated = {
          ...securityFilters,
          range: event.target.value
        };
        setSecurityFilters(updated);
        loadSecurityLogs(1, updated);
      }}
    >
      <option value="ALL">All Time</option>
      <option value="TODAY">Today</option>
      <option value="LAST_7_DAYS">Last 7 Days</option>
      <option value="LAST_30_DAYS">Last 30 Days</option>
    </select>
  </label>

  <label>
    Search Account
    <input
      type="search"
      placeholder="Enter name or email..."
      value={securityFilters.search}
      onChange={event =>
        setSecurityFilters({
          ...securityFilters,
          search: event.target.value
        })
      }
    />
  </label>

  <div className="dash-security-filter-actions">
    <button type="submit" disabled={securityLogsLoading}>
      Apply Filters
    </button>

    <button
      type="button"
      onClick={() => {
        const resetFilters = {
          event: 'ALL',
          outcome: 'ALL',
          range: 'ALL',
          search: ''
        };

        setSecurityFilters(resetFilters);
        loadSecurityLogs(1, resetFilters);
      }}
      disabled={securityLogsLoading}
    >
      Reset
    </button>
  </div>
</form>

{/* SECURITY STATISTICS */}
<div className="dash-security-stats">

          <div className="dash-security-stat">
            <span>Total Security Events</span>
            <strong>{statistics.total}</strong>
          </div>

          <div className="dash-security-stat dash-stat-success">
            <span>Successful Logins</span>
            <strong>{statistics.loginSuccess}</strong>
          </div>

          <div className="dash-security-stat dash-stat-failed">
            <span>Failed Logins</span>
            <strong>{statistics.loginFailed}</strong>
          </div>

          <div className="dash-security-stat dash-stat-success">
            <span>Successful Password Changes</span>
            <strong>{statistics.passwordSuccess}</strong>
          </div>

          <div className="dash-security-stat dash-stat-failed">
            <span>Failed Password Changes</span>
            <strong>{statistics.passwordFailed}</strong>
          </div>

        </div>

        {/* ACTIVITY HISTORY */}
        <div className="dash-activity-heading">
          <h4>Recent Security Events</h4>
          <span>{securityPagination.total} records</span>
        </div>

        {securityLogsLoading && (
          <div className="dash-activity-message">
            Loading security activity...
          </div>
        )}

        {securityLogsError && (
          <div className="dash-activity-error">
            {securityLogsError}
            <button
              type="button"
              onClick={() => loadSecurityLogs(securityPagination.page)}
            >
              Try again
            </button>
          </div>
        )}

        {!securityLogsLoading && !securityLogsError && securityLogs.length === 0 && (
          <div className="dash-activity-message">
            No security activity recorded yet.
          </div>
        )}

        {!securityLogsLoading && !securityLogsError && securityLogs.length > 0 && (
          <div className="dash-activity-list">

            {securityLogs.map(log => {
              const successful = log.outcome === 'SUCCESS';

              const eventTitles = {
                LOGIN_SUCCESS: 'Successful Login',
                LOGIN_FAILED: 'Failed Login Attempt',
                PASSWORD_CHANGE_SUCCESS: 'Password Changed Successfully',
                PASSWORD_CHANGE_FAILED: 'Failed Password Change Attempt'
              };

              const isLogin = (log.event || '').startsWith('LOGIN_');

              return (
                <div className="dash-activity-item" key={log._id}>

                  <div className={`dash-activity-icon ${successful ? 'success' : 'failed'}`}>
                    {isLogin
                      ? <Eye size={18} />
                      : <LockKeyhole size={18} />}
                  </div>

                  <div className="dash-activity-details">
                    <strong>
                      {eventTitles[log.event] || 'Unknown Security Event'}
                    </strong>

                    <span>
                      {log.userId?.name || 'Unknown account'}
                    </span>

                    <small>
                      {log.details || 'Security event recorded'}
                    </small>

                    <small>
                      {new Date(log.createdAt).toLocaleString()}
                    </small>

                    <small>
                      IP Address: {log.ipAddress || 'Unknown'}
                    </small>

                    <small className="dash-activity-device">
                      Browser / Device: {log.userAgent || 'Unknown'}
                    </small>
                  </div>

                  <span className={`dash-activity-badge ${successful ? 'success' : 'failed'}`}>
                    {successful ? 'SUCCESS' : 'FAILED'}
                  </span>

                </div>
              );
            })}

          </div>
        )}

        {/* PAGINATION */}
        {securityPagination.totalPages > 1 && (
          <div className="dash-security-pagination">

            <button
              type="button"
              disabled={securityPagination.page <= 1 || securityLogsLoading}
              onClick={() => loadSecurityLogs(securityPagination.page - 1)}
            >
              Previous
            </button>

            <span>
              Page {securityPagination.page} of {securityPagination.totalPages}
            </span>

            <button
              type="button"
              disabled={
                securityPagination.page >= securityPagination.totalPages ||
                securityLogsLoading
              }
              onClick={() => loadSecurityLogs(securityPagination.page + 1)}
            >
              Next
            </button>

          </div>
        )}

      </section>
    </div>
  );
}

  function renderAnalytics() {
    return (
      <>
        <div className="dash-stats-grid">
          <StatCard title="Order value" value={money(totalOrderValue)} subtitle="Accepted order value" icon={CircleDollarSign}/>
          <StatCard title="COD outstanding" value={money(codValue)} subtitle="Payment due on delivery" icon={Clock3}/>
          <StatCard title="Delivered" value={deliveredOrders.length} subtitle="Completed orders" icon={Truck}/>
          <StatCard title="Low stock" value={lowStock.length} subtitle="Ingredients below threshold" icon={Boxes}/>
        </div>

        <section className="dash-panel">
          <div className="dash-panel-heading">
            <div><span className="dash-kicker">ORDER PERFORMANCE</span><h3>Last seven days</h3></div>
          </div>
          <SalesChart orders={kitchenOrders}/>
        </section>

        <section className="dash-panel dash-analytics-note">
          <h3>How to read these figures</h3>
          <p>Order value represents accepted orders. COD outstanding represents money due when those orders arrive. Simulated online payments are demonstrations and are not real collected payments.</p>
          <p>Analytics use the latest 100 orders returned by the current backend.</p>
        </section>
      </>
    );
  }

  const renderSection = {
  overview: renderOverview,
  orders: renderOrders,
  menu: renderMenu,
  customers: renderCustomers,
  delivery: renderDelivery,
  inventory: renderInventory,
  support: () => <SupportChat />,
  analytics: renderAnalytics,
  security: renderSecurity
}[section];
  return (
    <Shell user={user} onLogout={onLogout}>
      <section className="dash-admin">
        <aside className="dash-sidebar">
          <SidebarContent/>
        </aside>

        {mobileMenu && (
          <div className="dash-mobile-overlay">
            <div className="dash-mobile-sidebar">
              <button className="dash-mobile-close" onClick={() => setMobileMenu(false)} aria-label="Close navigation"><X/></button>
              <SidebarContent/>
            </div>
          </div>
        )}

        <main className="dash-content">
          <header className="dash-topbar">
            <button className="dash-mobile-toggle" onClick={() => setMobileMenu(true)} aria-label="Open navigation"><Menu/></button>
            <div>
              <span className="dash-kicker">PALASH PIZZA MANAGEMENT</span>
              <h1>{activeSection}</h1>
            </div>
            <div className="dash-topbar-right">
              <span className="dash-admin-user"><i/> {user.name}</span>
              <button className="dash-refresh" onClick={refresh} aria-label="Refresh dashboard"><RefreshCw size={17}/></button>
            </div>
          </header>

          <div className="dash-content-inner">
            <div className="dash-welcome">
              <div>
                <h2>{section === 'overview' ? 'Good to see you.' : activeSection + '.'}</h2>
                <p>{section === 'overview' ? 'Here is what is happening at your restaurant today.' : `Manage your restaurant ${activeSection.toLowerCase()} from here.`}</p>
              </div>
              <span className="dash-live"><i/> LIVE DATA</span>
            </div>

            <Feedback message={error} error/>
            <Feedback message={notice}/>

            {loading ? <div className="dash-loading">Loading restaurant data…</div> : renderSection()}

            <footer className="dash-footer">
              <span>PALASH PIZZA · MANAGEMENT</span>
              <span>{lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString()}` : 'Waiting for data'}</span>
            </footer>
          </div>
        </main>
      </section>
    </Shell>
  );
}

export function RequireUser({ user, ready, admin = false, children }) {
  const location = useLocation();

  if (!ready) return <div className="loading-screen">Checking your seat…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: { pathname: location.pathname } }}/>;
  if (admin && user.role !== 'admin') return <Navigate to="/" replace/>;

  return children;
}