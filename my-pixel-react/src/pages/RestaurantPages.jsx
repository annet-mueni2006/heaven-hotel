import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useRestaurant } from "../context/useRestaurant";
import { getManagerStats, getOrders, getPayments, getSalesCsv } from "../services/restaurantApi";

const money = (amount) => `KSh ${Number(amount || 0).toLocaleString("en-KE")}`;
const statuses = ["Received", "Preparing", "Ready", "Served"];
const kitchenColumns = [
  { status: "Received", title: "New" },
  { status: "Preparing", title: "Preparing" },
  { status: "Ready", title: "Ready" },
];

function useOrders(poll = false) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      setOrders(await getOrders());
      setError("");
    } catch (issue) {
      setError(issue.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const initialTimer = window.setTimeout(refresh, 0);
    const pollTimer = poll ? window.setInterval(refresh, 5000) : null;
    return () => {
      window.clearTimeout(initialTimer);
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [poll, refresh]);

  return { orders, loading, error, refresh };
}

function LoadingState({ label = "Loading..." }) {
  return <div className="page-shell"><div className="skeleton" role="status" aria-label={label} /></div>;
}

function ErrorState({ message, retry }) {
  return <div className="page-shell"><div className="content-card status-state"><span className="empty-icon">!</span><h2>We couldn’t load this page</h2><p>{message}</p>{retry && <button className="button-outline" type="button" onClick={retry}>Try again</button>}</div></div>;
}

function EmptyState({ title, message, action }) {
  return <div className="content-card empty-state"><span className="empty-icon">✦</span><h2>{title}</h2><p>{message}</p>{action}</div>;
}

export function MyOrders() {
  const { user, tableNumber, addOrderToCart, cancelOrder, rateDish, updateProfile, callWaiter, logout, notify } = useRestaurant();
  const { orders, loading, error, refresh } = useOrders(true);
  const navigate = useNavigate();
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || "");
  const [profileError, setProfileError] = useState("");
  const [actionError, setActionError] = useState("");
  if (loading) return <LoadingState label="Loading your orders" />;
  if (error) return <ErrorState message={error} retry={refresh} />;
  const mine = orders.filter((order) => order.customerId === user.id);
  const activeOrders = mine.filter((order) => !["Served", "Cancelled"].includes(order.status));
  const activeOrder = activeOrders[0];
  const previousOrder = mine.find((order) => order.status === "Served");
  const dishCounts = mine.filter((order) => order.status !== "Cancelled").reduce((counts, order) => {
    order.items.forEach((item) => { counts[item.id] = (counts[item.id] || 0) + item.quantity; });
    return counts;
  }, {});
  const favourites = Object.entries(dishCounts).sort((a, b) => b[1] - a[1]).slice(0, 3);

  function reorder(items) {
    try {
      addOrderToCart(items);
      setActionError("");
      navigate("/cart");
    } catch (issue) {
      setActionError(issue.message);
    }
  }

  async function cancel(order) {
    if (order.status !== "Received" || !window.confirm("Cancel this order? This can only be done before the kitchen starts preparing it.")) return;
    try {
      await cancelOrder(order.id);
      await refresh();
      setActionError("");
    } catch (issue) {
      setActionError(issue.message);
    }
  }

  async function rate(orderId, itemId, rating) {
    try {
      await rateDish(orderId, itemId, rating);
      await refresh();
      setActionError("");
    } catch (issue) {
      setActionError(issue.message);
    }
  }

  function requestWaiter() {
    try {
      callWaiter(activeOrder?.tableNumber || tableNumber);
      setActionError("");
    } catch (issue) {
      setActionError(issue.message);
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    setProfileError("");
    try {
      await updateProfile(name, phone);
    } catch (issue) {
      setProfileError(issue.message);
    }
  }

  function signOut() {
    logout();
    notify("You’ve been logged out");
    navigate("/menu");
  }

  return <main className="page-shell customer-dashboard">
    <div className="page-header">
      <p className="eyebrow">Your table, all in one place</p>
      <h1 className="page-title">Hello, {user.name.split(" ")[0]}.</h1>
      <p className="page-subtitle">Keep an eye on your order and find a favourite for next time.</p>
    </div>
    {actionError && <p className="form-error" role="alert">{actionError}</p>}

    {activeOrder ? <section className="content-card customer-active-order">
      <div className="customer-section-heading">
        <div><p className="eyebrow">Happening now</p><h2 className="section-heading">Your active order</h2></div>
        <span className={`status-pill status-${activeOrder.status.toLowerCase()}`}>{activeOrder.status}</span>
      </div>
      <div className="active-order-meta">
        <span>Table <strong>{activeOrder.tableNumber}</strong></span>
        <span>Order <strong>{activeOrder.id}</strong></span>
        <span>Estimated wait <strong>{activeOrder.status === "Ready" ? "Ready now" : activeOrder.status === "Preparing" ? "About 10 min" : "About 15 min"}</strong></span>
      </div>
      <div className="progress-track" aria-label={`Order progress: ${activeOrder.status}`}>
        <div className="progress-fill" style={{ width: `${Math.max(0, statuses.indexOf(activeOrder.status)) * (76 / (statuses.length - 1))}%` }} />
        {statuses.map((status, index) => <div key={status} className={`progress-step${index <= statuses.indexOf(activeOrder.status) ? " complete" : ""}`}>
          <span className="progress-dot">{index < statuses.indexOf(activeOrder.status) ? "✓" : index + 1}</span><span>{status}</span>
        </div>)}
      </div>
      <div className="customer-active-bottom">
        <div><p className="order-items">{activeOrder.items.map((item) => `${item.quantity} × ${item.name}`).join(" · ")}</p><p className="payment-status">Payment <strong className={`payment-${(activeOrder.paymentStatus || "Unpaid").toLowerCase().replace(/\s/g, "-")}`}>{activeOrder.paymentStatus || "Unpaid"}</strong></p></div>
        <div className="customer-action-buttons">
          <Link className="button-outline" to={`/track/${activeOrder.id}`}>Track details</Link>
          {activeOrder.paymentStatus !== "Paid" && <Link className="button-primary" to={`/payment/${activeOrder.id}`}>Pay with M-Pesa</Link>}
          {activeOrder.status === "Received" && <button className="button-outline" type="button" onClick={() => cancel(activeOrder)}>Cancel order</button>}
          <button className="button-warm" type="button" onClick={requestWaiter}>Call waiter</button>
        </div>
      </div>
    </section> : <section className="content-card customer-no-active">
      <div><p className="eyebrow">No order in progress</p><h2 className="section-heading">Ready for something lovely?</h2><p className="page-subtitle">Browse the menu and we’ll keep you updated from here.</p></div>
      <Link className="button-primary" to="/menu">Explore the menu</Link>
      <button className="button-warm" type="button" onClick={requestWaiter}>Call waiter</button>
    </section>}

    <div className="customer-dashboard-grid">
      <section className="content-card customer-order-again">
        <div className="customer-section-heading"><div><p className="eyebrow">Your usual?</p><h2 className="section-heading">Order again</h2></div><span className="customer-icon" aria-hidden="true">↻</span></div>
        {previousOrder ? <>
          <p className="muted-small">From {new Date(previousOrder.createdAt).toLocaleDateString([], { dateStyle: "medium" })}</p>
          <p className="order-items">{previousOrder.items.map((item) => `${item.quantity} × ${item.name}`).join(" · ")}</p>
          <button className="button-primary" type="button" onClick={() => reorder(previousOrder.items)}>Add these dishes to my cart</button>
        </> : <p className="muted-small">Your past orders will appear here so you can reorder in one tap.</p>}
      </section>

      <section className="content-card customer-favourites">
        <div className="customer-section-heading"><div><p className="eyebrow">Most loved</p><h2 className="section-heading">Favourites</h2></div><span className="customer-icon" aria-hidden="true">♡</span></div>
        {favourites.length ? favourites.map(([id, count]) => {
          const dish = menuItems.find((item) => item.id === Number(id));
          const orderedItem = mine.flatMap((order) => order.items).find((item) => item.id === id);
          return <div className="favourite-row" key={id}><span>{dish?.name || orderedItem?.name}<small>Ordered {count} {count === 1 ? "time" : "times"}</small></span><button className="button-outline" type="button" onClick={() => reorder([{ ...(dish || orderedItem), quantity: 1 }])}>Order</button></div>;
        }) : <p className="muted-small">Your most-ordered dishes will show up here.</p>}
      </section>

      <section className="content-card customer-history">
        <div className="customer-section-heading"><div><p className="eyebrow">Your dining moments</p><h2 className="section-heading">Order history</h2></div></div>
        {mine.length ? <div className="customer-history-list">{mine.map((order) => <article className="customer-history-item" key={order.id}>
          <div className="customer-history-top"><div><strong>{new Date(order.createdAt).toLocaleDateString([], { dateStyle: "medium" })}</strong><span>Table {order.tableNumber} · {order.id}</span></div><strong>{money(order.total)}</strong></div>
          <p className="order-items">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(" · ")}</p>
          <div className="customer-history-bottom"><span className={`history-payment payment-${(order.paymentStatus || "Unpaid").toLowerCase().replace(/\s/g, "-")}`}>Payment: {order.paymentStatus || "Unpaid"}</span><span className={`status-pill status-${order.status.toLowerCase()}`}>{order.status}</span></div>
          {order.status === "Served" && <div className="dish-ratings">{order.items.map((item) => <div className="dish-rating" key={item.orderItemId}><span>{item.name}</span><div aria-label={`Rate ${item.name}`} className="rating-stars">{[1, 2, 3, 4, 5].map((rating) => <button key={rating} type="button" aria-label={`Rate ${item.name} ${rating} out of 5`} aria-pressed={item.rating === rating} className={rating <= (item.rating || 0) ? "selected" : ""} onClick={() => rate(order.id, item.orderItemId, rating)}>★</button>)}</div></div>)}</div>}
          {order.status === "Cancelled" && <p className="muted-small">This order was cancelled.</p>}
        </article>)}</div> : <EmptyState title="Your story starts here" message="Once you place your first order, you’ll find it here." action={<Link className="button-primary" to="/menu">Find something delicious</Link>} />}
      </section>

      <section className="content-card customer-profile">
        <div className="customer-section-heading"><div><p className="eyebrow">Just for you</p><h2 className="section-heading">Your profile</h2></div><span className="customer-icon" aria-hidden="true">☺</span></div>
        <form onSubmit={saveProfile}>
          <label className="form-field">Name<input autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} required minLength={2} /></label>
          <label className="form-field">Phone for M-Pesa<input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712 345 678" /></label>
          <p className="profile-email">{user.email}</p>
          {profileError && <p className="form-error" role="alert">{profileError}</p>}
          <button className="button-primary" type="submit">Save profile</button>
        </form>
        <button className="text-button profile-logout" type="button" onClick={signOut}>Log out</button>
      </section>
    </div>
  </main>;
}

export function TrackOrder() {
  const { orderId } = useParams();
  const { user } = useRestaurant();
  const { orders, loading, error, refresh } = useOrders(true);
  if (loading) return <LoadingState label="Loading order status" />;
  if (error) return <ErrorState message={error} retry={refresh} />;
  const order = orders.find((item) => item.id === orderId && item.customerId === user.id);
  if (!order) return <ErrorState message="We couldn’t find this order on your account." />;
  const activeIndex = statuses.indexOf(order.status);
  const progress = activeIndex <= 0 ? 0 : `${Math.min(activeIndex, statuses.length - 1) * (76 / (statuses.length - 1))}%`;

  return <main className="page-shell">
    <div className="page-header"><p className="eyebrow">The good stuff is on its way</p><h1 className="page-title">Follow your order</h1><p className="page-subtitle">We’ll keep this page up to date while you relax.</p></div>
    <section className="content-card track-card">
      <div className="track-summary"><div><h2 className="section-heading" style={{ fontSize: 22 }}>Table {order.tableNumber}</h2><p className="order-id">Order {order.id} · refreshes every 5 seconds</p></div><span className={`status-pill status-${order.status.toLowerCase()}`}>{order.status}</span></div>
      <div className="progress-track" aria-label={`Order progress: ${order.status}`}>
        <div className="progress-fill" style={{ width: progress }} />
        {statuses.map((status, index) => <div key={status} className={`progress-step${index <= activeIndex ? " complete" : ""}`}><span className="progress-dot">{index < activeIndex ? "✓" : index + 1}</span><span>{status}</span></div>)}
      </div>
      <p className="page-subtitle">Your order is <strong>{order.status.toLowerCase()}</strong>{order.status === "Served" ? " — enjoy every bite!" : " by our kitchen team."}</p>
      <div className="track-items">{order.items.map((item) => <span key={item.id}>{item.quantity} × {item.name}</span>)}</div>
      {order.paymentStatus !== "Paid" && <p className="muted-small" style={{ marginTop: 16 }}>Payment: {order.paymentStatus}</p>}
    </section>
  </main>;
}

export function Payment() {
  const { orderId } = useParams();
  const { user, updatePayment, notify } = useRestaurant();
  const { orders, loading, error, refresh } = useOrders(true);
  const [phone, setPhone] = useState(user.phone || "");
  const [formError, setFormError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  if (loading) return <LoadingState label="Loading payment" />;
  if (error) return <ErrorState message={error} retry={refresh} />;
  const order = orders.find((item) => item.id === orderId && item.customerId === user.id);
  if (!order) return <ErrorState message="We couldn’t find this order on your account." />;

  async function submit(event) {
    event.preventDefault();
    setFormError("");
    const cleaned = phone.replace(/[\s()-]/g, "");
    if (!/^(?:\+?254|0)(?:7|1)\d{8}$/.test(cleaned)) {
      setFormError("Enter a valid Kenyan mobile number, such as 0712 345 678.");
      return;
    }
    try {
      await updatePayment(order.id, cleaned);
      await refresh();
      setSubmitted(true);
      notify("Payment request saved — check the payment screen");
    } catch (issue) {
      setFormError(issue.message);
    }
  }

  if (order.paymentStatus === "Paid") {
    return <main className="page-shell"><section className="content-card status-state payment-panel"><span className="empty-icon">✓</span><p className="eyebrow">Payment complete</p><h2>Paid with M-Pesa</h2><p>Your payment of <strong>{money(order.total)}</strong> has been recorded.</p><Link to={`/track/${order.id}`} className="button-primary">Track my order</Link></section></main>;
  }

  if (submitted || order.paymentStatus !== "Unpaid") {
    return <main className="page-shell"><section className="content-card status-state payment-panel"><span className="empty-icon">⌛</span><p className="eyebrow">Almost there</p><h2>Waiting for payment</h2><p>Approve the M-Pesa prompt sent to <strong>{order.phone || phone}</strong>. Your order will update after Safaricom confirms the payment.</p><div className="payment-amount"><span>Order total</span><strong>{money(order.total)}</strong></div><Link to={`/track/${order.id}`} className="button-primary">Track my order</Link></section></main>;
  }

  return <main className="page-shell">
    <div className="page-header"><p className="eyebrow">A secure, simple checkout</p><h1 className="page-title">Pay with M-Pesa</h1><p className="page-subtitle">Enter the number you’d like to use for this payment.</p></div>
    <section className="content-card payment-panel">
      <div className="track-summary"><div><strong>Order {order.id}</strong><p className="order-id">Table {order.tableNumber}</p></div><span className="status-pill">{order.status}</span></div>
      <div className="payment-amount"><span>Total to pay</span><strong>{money(order.total)}</strong></div>
      <form onSubmit={submit}>
        <label className="form-field">M-Pesa phone number<input type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} placeholder="0712 345 678" required /></label>
        {formError && <p className="form-error" role="alert">{formError}</p>}
        <button className="button-primary" type="submit">Continue to payment</button>
      </form>
      <p className="payment-disclaimer">Continuing sends an M-Pesa STK prompt to your phone. The payment is recorded only after Safaricom confirms it.</p>
    </section>
  </main>;
}

export function Kitchen() {
  const { orders, loading, error, refresh } = useOrders(true);
  const { menuItems, soldOutItems, toggleDishAvailability, updateOrderStatus, notify } = useRestaurant();
  const [actionError, setActionError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const activeOrders = useMemo(() => orders.filter((order) => kitchenColumns.some((column) => column.status === order.status)), [orders]);
  const newOrderCount = activeOrders.filter((order) => order.status === "Received").length;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(timer);
  }, []);

  async function advance(order) {
    const transitions = { Received: "Preparing", Preparing: "Ready", Ready: "Served" };
    const next = transitions[order.status];
    if (!next) return;
    try {
      await updateOrderStatus(order.id, next);
      await refresh();
      notify(`Order ${order.id} marked ${next.toLowerCase()}`);
      setActionError("");
    } catch (issue) {
      setActionError(issue.message);
    }
  }

  async function toggleAvailability(dish) {
    try {
      await toggleDishAvailability(dish.id);
      setActionError("");
    } catch (issue) {
      setActionError(issue.message);
    }
  }

  if (loading) return <LoadingState label="Loading kitchen orders" />;
  if (error) return <ErrorState message={error} retry={refresh} />;
  return <main className="page-shell kitchen-dashboard">
    <div className="kitchen-header"><div><p className="eyebrow">Kitchen display</p><h1 className="page-title">Kitchen orders</h1><p className="page-subtitle">One tap to move every dish along. New orders are highlighted automatically.</p></div><span className="live-indicator">Live · refreshes every 5 seconds</span></div>
    <div className="dashboard-layout kitchen-dashboard-layout">
      <nav className="dashboard-sidebar" aria-label="Kitchen dashboard sections">
        <h2>Kitchen</h2>
        <a href="#kitchen-orders">Order board <span>{activeOrders.length}</span></a>
        <a href="#kitchen-availability">Item availability</a>
      </nav>
      <div className="dashboard-content">
        {actionError && <p className="form-error" role="alert">{actionError}</p>}
        <div className={`kitchen-alert${newOrderCount ? " has-new-orders" : ""}`} role="status" aria-live="polite">
          {newOrderCount ? `${newOrderCount} new ${newOrderCount === 1 ? "order" : "orders"} need attention` : "No new orders"}
        </div>
        <p className="kitchen-board-hint" id="kitchen-board-hint">On smaller screens, scroll horizontally to view each order status.</p>
        <div id="kitchen-orders" className="kitchen-board-scroll" role="region" aria-label="Kitchen order board" aria-describedby="kitchen-board-hint" tabIndex={0}>
          <div className="kitchen-board">
            {kitchenColumns.map((column) => {
              const columnOrders = activeOrders.filter((order) => order.status === column.status);
              return <section className={`kitchen-column kitchen-column-${column.status.toLowerCase()}`} key={column.status} aria-label={`${column.title} orders`}>
                <header className="kitchen-column-heading"><h2>{column.title}</h2><span aria-label={`${columnOrders.length} ${column.title.toLowerCase()} orders`}>{columnOrders.length}</span></header>
                {columnOrders.length === 0 ? <p className="kitchen-column-empty">No orders here</p> : columnOrders.map((order) => {
                  const ageMinutes = Math.max(0, Math.floor((now - new Date(order.createdAt).getTime()) / 60000));
                  const elapsed = ageMinutes < 1 ? "Just now" : ageMinutes < 60 ? `${ageMinutes}m ago` : `${Math.floor(ageMinutes / 60)}h ${ageMinutes % 60}m ago`;
                  const isLate = now - new Date(order.createdAt).getTime() > 15 * 60 * 1000;
                  const isTakeaway = order.orderType === "Takeaway" || String(order.tableNumber).toLowerCase() === "takeaway";
                  const actionLabel = order.status === "Received" ? "Start preparing" : order.status === "Preparing" ? "Mark ready" : "Mark served";
                  return <article className={`kitchen-card${order.status === "Received" ? " is-new" : ""}${isLate ? " is-late" : ""}`} key={order.id}>
                    <div className="kitchen-order-heading">
                      <div><h3>{isTakeaway ? "Takeaway" : `Table ${order.tableNumber}`}</h3><p>Order {order.id}</p></div>
                      {order.status === "Received" && <span className="kitchen-new-badge">NEW</span>}
                    </div>
                    <div className={`kitchen-order-time${isLate ? " late-time" : ""}`}>{isLate && <strong>WAITING OVER 15 MIN</strong>}<span>{elapsed}</span></div>
                    <div className="kitchen-items">{order.items.map((item) => <div key={item.id}><strong>{item.quantity}×</strong> {item.name}</div>)}</div>
                    {order.notes && <p className="kitchen-order-notes"><strong>Notes</strong> {order.notes}</p>}
                    <button className="kitchen-action" type="button" aria-label={`${actionLabel} order ${order.id}, ${isTakeaway ? "takeaway" : `table ${order.tableNumber}`}`} onClick={() => advance(order)}>{actionLabel} <span aria-hidden="true">→</span></button>
                  </article>;
                })}
              </section>;
            })}
          </div>
        </div>
        <section className="kitchen-availability" id="kitchen-availability">
          <header className="kitchen-column-heading"><div><h2>Item availability</h2><p>Sold-out changes appear on the customer menu.</p></div></header>
          <div className="availability-list">{menuItems.map((dish) => {
            const soldOut = soldOutItems.includes(dish.id);
            return <div className="availability-row" key={dish.id}>
              <span>{dish.name}<small>{dish.category}</small></span>
              <button type="button" className={`availability-toggle${soldOut ? " is-sold-out" : ""}`} aria-label={`${soldOut ? "Mark available" : "Mark sold out"}: ${dish.name}`} aria-pressed={soldOut} onClick={() => toggleAvailability(dish)}>{soldOut ? "Sold out" : "Available"}</button>
            </div>;
          })}</div>
        </section>
      </div>
    </div>
  </main>;
}

export function Dashboard() {
  const { orders, loading, error, refresh } = useOrders(true);
  const {
    user, menuItems, soldOutItems, toggleDishAvailability, saveDish, deleteDish,
    staffAccounts, inactiveStaff, createStaffAccount, setStaffActive,
  } = useRestaurant();
  const [now, setNow] = useState(() => new Date());
  const [chartMode, setChartMode] = useState("week");
  const [dishForm, setDishForm] = useState({ id: "", name: "", category: "Mains", description: "", price: "", badge: "", image: "" });
  const [menuError, setMenuError] = useState("");
  const [staffForm, setStaffForm] = useState({ name: "", email: "", password: "", role: "kitchen" });
  const [staffError, setStaffError] = useState("");
  const [payments, setPayments] = useState([]);
  const [paymentsError, setPaymentsError] = useState("");
  const [paymentReload, setPaymentReload] = useState(0);
  const [stats, setStats] = useState(null);
  const [statsError, setStatsError] = useState("");
  const [reportError, setReportError] = useState("");
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    getPayments().then((items) => {
      if (active) {
        setPayments(items);
        setPaymentsError("");
      }
    }).catch((issue) => {
      if (active) setPaymentsError(issue.message);
    });
    return () => { active = false; };
  }, [paymentReload]);
  useEffect(() => {
    const timer = window.setInterval(() => setPaymentReload((value) => value + 1), 30000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    const loadStats = () => getManagerStats().then((result) => {
      if (active) {
        setStats(result);
        setStatsError("");
      }
    }).catch((issue) => {
      if (active) setStatsError(issue.message);
    });
    loadStats();
    const timer = window.setInterval(loadStats, 30000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const todayKey = now.toDateString();
  const todaysOrders = orders.filter((order) => new Date(order.createdAt).toDateString() === todayKey);
  const revenueOrders = orders.filter((order) => order.status !== "Cancelled");
  const salesToday = revenueOrders
    .filter((order) => new Date(order.createdAt).toDateString() === todayKey)
    .reduce((sum, order) => sum + Number(order.total || 0), 0);
  const pendingOrders = orders.filter((order) => !["Served", "Cancelled"].includes(order.status)).length;
  const preparationTimes = orders
    .filter((order) => order.preparingAt && order.readyAt)
    .map((order) => (new Date(order.readyAt).getTime() - new Date(order.preparingAt).getTime()) / 60000)
    .filter((minutes) => Number.isFinite(minutes) && minutes >= 0);
  const averagePrepMinutes = preparationTimes.length
    ? preparationTimes.reduce((sum, minutes) => sum + minutes, 0) / preparationTimes.length
    : null;
  const chartData = chartMode === "hour"
    ? Array.from({ length: 24 }, (_, hour) => {
        const hourOrders = revenueOrders.filter((order) => {
          const created = new Date(order.createdAt);
          return created.toDateString() === todayKey && created.getHours() === hour;
        });
        return {
          key: String(hour),
          label: hour % 4 === 0 ? new Date(2000, 0, 1, hour).toLocaleTimeString([], { hour: "numeric" }) : "",
          value: hourOrders.reduce((sum, order) => sum + Number(order.total || 0), 0),
        };
      })
    : Array.from({ length: 7 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (6 - index));
      const dayOrders = revenueOrders.filter((order) => new Date(order.createdAt).toDateString() === date.toDateString());
      return {
        key: date.toISOString().slice(0, 10),
        label: date.toLocaleDateString([], { weekday: "short" }),
        value: dayOrders.reduce((sum, order) => sum + Number(order.total || 0), 0),
      };
    });
  const chartMaximum = Math.max(...chartData.map((item) => item.value), 1);
  const topDishes = useMemo(() => {
    const quantities = new Map(menuItems.map((dish) => [dish.id, { id: dish.id, name: dish.name, quantity: 0 }]));
    orders.forEach((order) => {
      if (order.status === "Cancelled" || new Date(order.createdAt).getTime() < now.getTime() - 7 * 86400000) return;
      (order.items || []).forEach((item) => {
        const key = item.id || item.name;
        const current = quantities.get(key) || { id: key, name: item.name, quantity: 0 };
        current.quantity += Number(item.quantity || 0);
        quantities.set(key, current);
      });
    });
    return [...quantities.values()].sort((first, second) => second.quantity - first.quantity || first.name.localeCompare(second.name));
  }, [menuItems, now, orders]);
  const liveOrders = orders.filter((order) => ["Received", "Preparing", "Ready"].includes(order.status));
  const menuCategories = [...new Set(["Breakfast", "Mains", "Pizza", "Desserts", "Drinks", ...menuItems.map((dish) => dish.category)])];

  function editDish(dish) {
    setDishForm({ ...dish, price: String(dish.price) });
    setMenuError("");
  }

  function resetDishForm() {
    setDishForm({ id: "", name: "", category: "Mains", description: "", price: "", badge: "", image: "" });
    setMenuError("");
  }

  function uploadDishPhoto(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setMenuError("Choose a JPEG, PNG, or WebP image.");
      return;
    }
    if (file.size > 700 * 1024) {
      setMenuError("Choose an image smaller than 700 KB for browser storage.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setDishForm((current) => ({ ...current, image: String(reader.result || "") }));
    reader.onerror = () => setMenuError("The photo could not be read. Please choose another image.");
    reader.readAsDataURL(file);
  }

  async function submitDish(event) {
    event.preventDefault();
    setMenuError("");
    try {
      await saveDish(dishForm);
      resetDishForm();
    } catch (issue) {
      setMenuError(issue.message);
    }
  }

  async function removeDish(dish) {
    if (!window.confirm(`Remove ${dish.name} from the menu? Past orders will keep their saved item details.`)) return;
    try {
      await deleteDish(dish.id);
      if (dishForm.id === dish.id) resetDishForm();
      setMenuError("");
    } catch (issue) {
      setMenuError(issue.message);
    }
  }

  async function setDishAvailable(dish) {
    setMenuError("");
    try {
      await toggleDishAvailability(dish.id);
    } catch (issue) {
      setMenuError(issue.message);
    }
  }

  async function submitStaff(event) {
    event.preventDefault();
    setStaffError("");
    try {
      await createStaffAccount(staffForm.name, staffForm.email, staffForm.password, staffForm.role);
      setStaffForm({ name: "", email: "", password: "", role: "kitchen" });
    } catch (issue) {
      setStaffError(issue.message);
    }
  }

  async function toggleStaff(account) {
    const isActive = !inactiveStaff.includes(account.id);
    try {
      await setStaffActive(account.id, !isActive);
      setStaffError("");
    } catch (issue) {
      setStaffError(issue.message);
    }
  }

  async function exportSalesCsv() {
    setReportError("");
    try {
      const file = await getSalesCsv();
      const url = URL.createObjectURL(file);
      const link = document.createElement("a");
      link.href = url;
      link.download = `heaven-hotel-sales-${now.toISOString().slice(0, 10)}.csv`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (issue) {
      setReportError(issue.message);
    }
  }

  if (loading) return <LoadingState label="Loading manager dashboard" />;
  if (error) return <ErrorState message={error} retry={refresh} />;
  return <main className="page-shell manager-dashboard">
    <div className="dashboard-header"><div><p className="eyebrow">Heaven Hotel · Operations</p><h1 className="page-title">Manager dashboard</h1><p className="page-subtitle">{now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })} · Welcome, {user.name}</p></div><span className="live-indicator">Live · refreshes every 5 seconds</span></div>
    <div className="dashboard-layout manager-dashboard-layout">
      <nav className="dashboard-sidebar" aria-label="Manager dashboard sections">
        <h2>Overview</h2>
        <a href="#manager-overview">Today's summary</a>
        <a href="#manager-sales">Sales</a>
        <a href="#manager-top-dishes">Top dishes</a>
        <a href="#manager-live-orders">Live orders <span>{liveOrders.length}</span></a>
        <a href="#manager-menu">Menu management</a>
        <a href="#manager-staff">Staff management</a>
        <a href="#manager-payments">Payments</a>
        <a href="#manager-reports">Reports</a>
      </nav>
      <div className="dashboard-content">
    <section className="manager-summary-grid" id="manager-overview" aria-label="Today's summary">
      {statsError && <p className="form-error" role="alert">{statsError}</p>}
      <article className="manager-summary-card"><span>Orders today</span><strong>{stats?.orders_today ?? todaysOrders.length}</strong></article>
      <article className="manager-summary-card"><span>Sales today</span><strong>{money(stats?.sales_today ?? salesToday)}</strong></article>
      <article className="manager-summary-card"><span>Pending orders</span><strong>{stats?.pending_orders ?? pendingOrders}</strong></article>
      <article className="manager-summary-card"><span>Average prep time</span><strong>{stats ? stats.average_prep_minutes === null ? "—" : stats.average_prep_minutes < 1 ? "<1 min" : `${Math.round(stats.average_prep_minutes)} min` : averagePrepMinutes === null ? "—" : averagePrepMinutes < 1 ? "<1 min" : `${averagePrepMinutes.toFixed(0)} min`}</strong><small>{preparationTimes.length ? `From ${preparationTimes.length} ready orders` : "Recorded as orders move to Ready"}</small></article>
    </section>

    <div className="manager-dashboard-grid">
      <section className="content-card manager-panel manager-sales-panel" id="manager-sales">
        <div className="manager-panel-heading"><div><p className="eyebrow">Revenue overview</p><h2>Sales</h2></div>
          <div className="chart-switch" role="group" aria-label="Sales chart range">
            <button type="button" className={chartMode === "week" ? "active" : ""} aria-pressed={chartMode === "week"} onClick={() => setChartMode("week")}>7 days</button>
            <button type="button" className={chartMode === "hour" ? "active" : ""} aria-pressed={chartMode === "hour"} onClick={() => setChartMode("hour")}>Today by hour</button>
          </div>
        </div>
        <div className={`sales-chart${chartMode === "hour" ? " hourly-chart" : ""}`} role="img" aria-label={chartMode === "week" ? "Sales totals for the last seven days" : "Sales totals by hour today"}>
          {chartData.map((item) => <div className="sales-chart-column" key={item.key} title={`${item.label || item.key}: ${money(item.value)}`}>
            <span className="sales-chart-value">{item.value ? chartMode === "hour" ? `${(item.value / 1000).toFixed(1)}k` : money(item.value) : ""}</span>
            <div className="sales-chart-bar-wrap"><div className="sales-chart-bar" style={{ height: `${Math.max(3, (item.value / chartMaximum) * 100)}%` }} /></div>
            <span className="sales-chart-label">{item.label}</span>
          </div>)}
        </div>
        <p className="chart-caption">Order value, excluding cancelled orders.</p>
      </section>

      <section className="content-card manager-panel" id="manager-top-dishes">
        <div className="manager-panel-heading"><div><p className="eyebrow">Last 7 days</p><h2>Top dishes</h2></div></div>
        {topDishes.length ? <div className="top-dishes-list">{topDishes.map((dish, index) => {
          const maxQuantity = Math.max(topDishes[0]?.quantity || 0, 1);
          return <div className={`top-dish-row${index === 0 && dish.quantity > 0 ? " best-seller" : ""}${index === topDishes.length - 1 ? " low-seller" : ""}`} key={dish.id}>
            <span className="top-dish-rank">{index + 1}</span><div className="top-dish-details"><div><strong>{dish.name}</strong><span>{dish.quantity} sold</span></div><div className="top-dish-track"><span style={{ width: `${(dish.quantity / maxQuantity) * 100}%` }} /></div></div>
          </div>;
        })}</div> : <p className="muted-small">No dish sales recorded yet.</p>}
        <p className="chart-caption">Lowest-selling items appear at the bottom, including dishes with no sales.</p>
      </section>

      <section className="content-card manager-panel manager-live-panel" id="manager-live-orders">
        <div className="manager-panel-heading"><div><p className="eyebrow">Kitchen snapshot</p><h2>Live orders</h2></div><span className="manager-count">{liveOrders.length}</span></div>
        {liveOrders.length ? <div className="manager-live-list">{liveOrders.map((order) => <article className="manager-live-order" key={order.id}>
          <div><strong>{order.orderType === "Takeaway" || String(order.tableNumber).toLowerCase() === "takeaway" ? "Takeaway" : `Table ${order.tableNumber}`}</strong><span>{order.id} · {(order.items || []).map((item) => `${item.quantity} × ${item.name}`).join(", ")}</span>{order.notes && <small>Note: {order.notes}</small>}</div>
          <span className={`status-pill status-${order.status.toLowerCase()}`}>{order.status}</span>
        </article>)}</div> : <p className="muted-small">There are no orders in the kitchen right now.</p>}
      </section>

      <section className="content-card manager-panel manager-menu-panel" id="manager-menu">
        <div className="manager-panel-heading"><div><p className="eyebrow">Keep the menu current</p><h2>Menu management</h2></div><span className="manager-count">{menuItems.length} dishes</span></div>
        <div className="manager-menu-layout">
          <form className="manager-form" onSubmit={submitDish}>
            <h3>{dishForm.id ? "Edit dish" : "Add a dish"}</h3>
            <label className="form-field">Dish name<input value={dishForm.name} onChange={(event) => setDishForm({ ...dishForm, name: event.target.value })} required minLength={2} maxLength={70} /></label>
            <div className="manager-form-pair">
              <label className="form-field">Category<select value={dishForm.category} onChange={(event) => setDishForm({ ...dishForm, category: event.target.value })}>{menuCategories.map((category) => <option key={category} value={category}>{category}</option>)}</select></label>
              <label className="form-field">Price (KSh)<input type="number" min="1" step="1" value={dishForm.price} onChange={(event) => setDishForm({ ...dishForm, price: event.target.value })} required /></label>
            </div>
            <label className="form-field">Description<textarea rows={3} maxLength={180} value={dishForm.description} onChange={(event) => setDishForm({ ...dishForm, description: event.target.value })} required /></label>
            <label className="form-field">Badge (optional)<input maxLength={30} value={dishForm.badge} onChange={(event) => setDishForm({ ...dishForm, badge: event.target.value })} placeholder="Chef's pick" /></label>
            <label className="form-field">Dish photo<input type="file" accept="image/*" onChange={uploadDishPhoto} /></label>
            {dishForm.image && <img className="dish-form-preview" src={dishForm.image} alt="Dish preview" />}
            {menuError && <p className="form-error" role="alert">{menuError}</p>}
            <div className="manager-form-actions"><button className="button-primary" type="submit">{dishForm.id ? "Save changes" : "Add dish"}</button>{dishForm.id && <button className="button-outline" type="button" onClick={resetDishForm}>Cancel edit</button>}</div>
          </form>
          <div className="manager-menu-list">{menuItems.length ? menuItems.map((dish) => {
            const soldOut = soldOutItems.includes(dish.id);
            return <article className="manager-menu-item" key={dish.id}>
              {dish.image ? <img src={dish.image} alt="" /> : <span className="manager-menu-placeholder" aria-hidden="true">H</span>}
              <div className="manager-menu-item-details"><strong>{dish.name}</strong><span>{dish.category} · {money(dish.price)}</span><span className={soldOut ? "manager-sold-out" : "manager-available"}>{soldOut ? "Sold out" : "Available"}</span></div>
              <div className="manager-menu-item-actions"><button className="button-outline" type="button" onClick={() => editDish(dish)}>Edit</button><button className="button-outline" type="button" onClick={() => setDishAvailable(dish)}>{soldOut ? "Enable" : "Sold out"}</button><button className="text-button" type="button" onClick={() => removeDish(dish)}>Delete</button></div>
            </article>;
          }) : <p className="muted-small">No dishes in the menu.</p>}</div>
        </div>
      </section>

      <section className="content-card manager-panel manager-staff-panel" id="manager-staff">
        <div className="manager-panel-heading"><div><p className="eyebrow">Team access</p><h2>Staff management</h2></div><span className="manager-count">{staffAccounts.length} staff accounts</span></div>
        <form className="manager-staff-form" onSubmit={submitStaff}>
          <label className="form-field">Staff name<input autoComplete="name" value={staffForm.name} onChange={(event) => setStaffForm({ ...staffForm, name: event.target.value })} required minLength={2} /></label>
          <label className="form-field">Email<input type="email" autoComplete="email" value={staffForm.email} onChange={(event) => setStaffForm({ ...staffForm, email: event.target.value })} required /></label>
          <label className="form-field">Staff role<select value={staffForm.role} onChange={(event) => setStaffForm({ ...staffForm, role: event.target.value })}><option value="kitchen">Kitchen chef</option><option value="manager">Manager</option></select></label>
          <label className="form-field">Temporary password<input type="password" autoComplete="new-password" value={staffForm.password} onChange={(event) => setStaffForm({ ...staffForm, password: event.target.value })} required minLength={8} /></label>
          {staffError && <p className="form-error" role="alert">{staffError}</p>}
          <button className="button-primary" type="submit">Create staff account</button>
        </form>
        <div className="manager-staff-list">{staffAccounts.map((account) => {
          const active = !inactiveStaff.includes(account.id);
          return <div className="manager-staff-row" key={account.id}><div><strong>{account.name}</strong><span>{account.role === "kitchen" ? "Kitchen chef" : "Manager"} · {account.email}</span></div>{account.role === "kitchen" && <button className={`staff-state-button${active ? "" : " inactive"}`} type="button" onClick={() => toggleStaff(account)}>{active ? "Deactivate" : "Reactivate"}</button>}</div>;
        })}</div>
      </section>

      <section className="content-card manager-panel manager-payments-panel" id="manager-payments">
        <div className="manager-panel-heading"><div><p className="eyebrow">M-Pesa activity</p><h2>Payments</h2></div></div>
        {paymentsError && <p className="form-error" role="alert">{paymentsError} <button type="button" className="text-button" onClick={() => setPaymentReload((value) => value + 1)}>Retry</button></p>}
        {payments.length ? <div className="manager-payment-table-wrap"><table className="manager-payment-table">
          <thead><tr><th>Order</th><th>Date</th><th>Phone</th><th>Amount</th><th>Status</th></tr></thead>
          <tbody>{payments.map((payment) => <tr key={payment.id}><td>{payment.orderId}</td><td>{new Date(payment.createdAt).toLocaleDateString()}</td><td>{payment.phone || "—"}</td><td>{money(payment.amount)}</td><td><span className={`payment-status-tag payment-${payment.status.toLowerCase().replace(/\s/g, "-")}`}>{payment.status}</span></td></tr>)}</tbody>
        </table></div> : <p className="muted-small">No payment records yet.</p>}
      </section>

      <section className="content-card manager-panel manager-reports-panel" id="manager-reports">
        <div><p className="eyebrow">Take the numbers with you</p><h2>Reports</h2><p className="page-subtitle">Download order and payment details as a spreadsheet-friendly CSV.</p></div>
        <button className="button-primary" type="button" onClick={exportSalesCsv}>Export sales CSV</button>
        {reportError && <p className="form-error" role="alert">{reportError}</p>}
        <p className="chart-caption">{orders.length} orders included · cancellations are marked in the export.</p>
      </section>
    </div>
      </div>
    </div>
  </main>;
}

export function NotFound() {
  return <main className="page-shell"><div className="content-card status-state"><span className="empty-icon">?</span><h2>We can’t find that page</h2><p>Let’s get you back to something delicious.</p><Link className="button-primary" to="/menu">Back to the menu</Link></div></main>;
}
