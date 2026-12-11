import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useRestaurant } from "../context/useRestaurant";

const money = (amount) => `KSh ${amount.toLocaleString("en-KE")}`;

export default function Cart() {
  const { cart, tableNumber, soldOutItems, setTableNumber, changeQuantity, removeFromCart, createOrder, user, notify } = useRestaurant();
  const [error, setError] = useState("");
  const [notes, setNotes] = useState("");
  const [orderType, setOrderType] = useState("table");
  const [submitting, setSubmitting] = useState(false);
  const navigate = useNavigate();
  const total = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  async function placeOrder() {
    setError("");
    if (!user) {
      navigate("/login", { state: { from: "/cart" } });
      notify("Please log in to place your order", "error");
      return;
    }
    if (user.role !== "customer") {
      setError("Only customer accounts can place an order.");
      return;
    }
    if (orderType === "table" && !/^[0-9]{1,3}$/.test(tableNumber)) {
      setError("Enter your table number so we know where to bring your order.");
      return;
    }
    setSubmitting(true);
    try {
      const order = await createOrder(orderType === "takeaway" ? "Takeaway" : tableNumber, notes);
      notify("Order placed — one last step, add your M-Pesa number");
      navigate(`/payment/${order.id}`);
    } catch (issue) {
      setError(issue.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="page-shell">
      <div className="page-header"><p className="eyebrow">Almost yours</p><h1 className="page-title">Your order</h1><p className="page-subtitle">A few lovely things, coming right up.</p></div>
      {cart.length === 0 ? <div className="content-card empty-state"><span className="empty-icon">♧</span><h2>Your cart is waiting</h2><p>There’s nothing here yet. Take a look at the menu and find something you love.</p><Link className="button-primary" to="/menu">Browse the menu</Link></div> : (
        <div className="cart-layout">
          <section className="content-card">
            <h2 className="section-heading" style={{ fontSize: 21, marginBottom: 19 }}>Your dishes <span className="muted-small">({cart.length} items)</span></h2>
            {cart.map((item) => <article className="cart-row" key={item.id}>
              {item.image && <img className="cart-thumb" src={item.image} alt="" />}
              <div><h3>{item.name}</h3><p>{money(item.price)} each</p>{soldOutItems.includes(item.id) && <p className="cart-sold-out">Sold out — remove to continue</p>}<div className="quantity-control"><button type="button" aria-label={`Remove one ${item.name}`} onClick={() => changeQuantity(item.id, -1)}>−</button><span>{item.quantity}</span><button type="button" aria-label={`Add one ${item.name}`} disabled={soldOutItems.includes(item.id)} onClick={() => changeQuantity(item.id, 1)}>+</button></div></div>
              <div className="cart-row-right"><span>{money(item.price * item.quantity)}</span><button className="text-button" type="button" onClick={() => removeFromCart(item.id)}>Remove</button></div>
            </article>)}
            <Link to="/menu" className="button-outline" style={{ display: "inline-block", marginTop: 16 }}>← Add more dishes</Link>
          </section>
          <aside className="content-card summary-card">
            <h2>Order summary</h2>
            <label className="inline-field">Order type
              <select value={orderType} onChange={(event) => setOrderType(event.target.value)}>
                <option value="table">Dine in</option>
                <option value="takeaway">Takeaway</option>
              </select>
            </label>
            {orderType === "table" && <label className="inline-field">Table number
              <input inputMode="numeric" value={tableNumber} onChange={(event) => setTableNumber(event.target.value)} placeholder="Enter your table number" />
            </label>}
            <label className="inline-field">Order notes
              <textarea value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={240} placeholder="e.g. no onions, extra spicy" rows={3} />
            </label>
            <div className="summary-line"><span>Subtotal</span><span>{money(total)}</span></div>
            <div className="summary-line"><span>Service</span><span>Included</span></div>
            <div className="summary-line summary-total"><span>Total</span><span>{money(total)}</span></div>
            {cart.some((item) => soldOutItems.includes(item.id)) && <p className="form-error" role="alert">Remove sold-out dishes before placing this order.</p>}
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button-primary" type="button" onClick={placeOrder} disabled={submitting || cart.some((item) => soldOutItems.includes(item.id))}>{submitting ? "Placing order..." : `Place your order · ${money(total)}`}</button>
            <p className="summary-note">After you place your order, you can request an M-Pesa STK prompt from the payment screen.</p>
          </aside>
        </div>
      )}
    </main>
  );
}
