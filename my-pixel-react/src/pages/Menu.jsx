import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useRestaurant } from "../context/useRestaurant";

const categories = ["All", "Breakfast", "Mains", "Pizza", "Desserts", "Drinks"];
const money = (amount) => `KSh ${amount.toLocaleString("en-KE")}`;

export default function Menu() {
  const [category, setCategory] = useState("All");
  const [, setSearchParams] = useSearchParams();
  const { addToCart, menuItems, menuLoading: loading, menuError, refreshMenu, soldOutItems, tableNumber, setTableNumber } = useRestaurant();
  const items = useMemo(() => category === "All"
    ? menuItems
    : menuItems.filter((item) => item.category === category), [category, menuItems]);

  function updateTable(value) {
    setTableNumber(value);
    if (value) setSearchParams({ table: value }, { replace: true });
    else setSearchParams({}, { replace: true });
  }

  return (
    <main className="page-shell">
      <section id="our-menu">
        <div className="menu-heading">
          <div><p className="eyebrow">Made fresh, just for you</p><h2>Our menu</h2><p>Thoughtful ingredients. A little extra love.</p></div>
          <label className="table-chip">Your table
            <input aria-label="Table number" inputMode="numeric" value={tableNumber} onChange={(event) => updateTable(event.target.value)} placeholder="No." style={{ width: 48, border: 0, outline: 0, color: "inherit", background: "transparent", textAlign: "center", fontSize: 14, fontWeight: 700 }} />
          </label>
        </div>
        <div className="category-list" role="group" aria-label="Filter menu by category">
          {categories.map((name) => <button key={name} type="button" aria-pressed={category === name} className={`category-button${category === name ? " active" : ""}`} onClick={() => setCategory(name)}>{name}</button>)}
        </div>
        {loading ? <div className="food-grid" role="status" aria-label="Loading menu">{[1, 2, 3].map((item) => <div className="skeleton" key={item} />)}</div> : menuError
          ? <div className="empty-state" role="alert"><h3>Menu unavailable</h3><p>{menuError}</p><button className="button-outline" type="button" onClick={() => refreshMenu().catch(() => {})}>Try again</button></div>
          : items.length === 0
          ? <div className="empty-state"><h3>No dishes in this category yet</h3><p>Try another menu category.</p></div>
          : <div className="food-grid">
            {items.map((dish) => (
              <article className="food-card" key={dish.id}>
                <div className="food-image">{dish.image && <img src={dish.image} alt={dish.name} loading="lazy" />}{dish.badge && <span className="food-badge">{dish.badge}</span>}</div>
                <div className="food-content">
                  <div className="food-name-line"><h3 className="food-name">{dish.name}</h3><span className="food-price">{money(dish.price)}</span></div>
                  <p className="food-description">{dish.description}</p>
                  <div className="food-bottom"><span>★ {dish.rating} · {dish.category}</span>{soldOutItems.includes(dish.id)
                    ? <button type="button" className="button-primary sold-out-button" disabled>Sold out</button>
                    : <button type="button" className="button-primary" onClick={() => addToCart(dish)}>Add to order +</button>}</div>
                </div>
              </article>
            ))}
          </div>}
        <p className="menu-footnote">Have something in mind? Add it to your order and <Link to="/cart">review your cart</Link>.</p>
      </section>
    </main>
  );
}
