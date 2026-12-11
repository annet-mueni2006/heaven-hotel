import { Link, NavLink, useNavigate } from "react-router-dom";
import { useRestaurant } from "../context/useRestaurant";

export default function Navbar() {
  const { user, cart, logout } = useRestaurant();
  const navigate = useNavigate();
  const count = cart.reduce((total, item) => total + item.quantity, 0);

  function signOut() {
    logout();
    navigate("/");
  }

  return (
    <header className="topbar">
      <Link to="/" className="brand" aria-label="Heaven Hotel home">
        <span className="brand-mark">H</span>
        <span>heaven<span className="brand-light">hotel</span><small>GOOD FOOD. GOOD MOOD.</small></span>
      </Link>
      <nav className="nav-links" aria-label="Main navigation">
        <NavLink to="/" end>Home</NavLink>
        <NavLink to="/menu">Menu</NavLink>
        {user?.role === "customer" && <NavLink to="/my-orders">My orders</NavLink>}
        {user?.role === "kitchen" && <NavLink to="/kitchen">Kitchen</NavLink>}
        {user?.role === "manager" && <NavLink to="/dashboard">Dashboard</NavLink>}
      </nav>
      <div className="nav-actions">
        <Link to="/cart" className="cart-link" aria-label={`Cart, ${count} items`}>
          <svg aria-hidden="true" viewBox="0 0 24 24" className="cart-icon">
            <path d="M5 8h14l-1 13H6L5 8Z" />
            <path d="M9 8a3 3 0 0 1 6 0" />
          </svg>
          <span className="cart-label">Cart</span>
          <span className="cart-count">{count}</span>
        </Link>
        {user ? (
          <div className="account-actions">
            <span className="user-greeting">{user.name.split(" ")[0]}</span>
            <button type="button" className="nav-login" onClick={signOut}>Log out</button>
          </div>
        ) : <Link className="nav-login" to="/login">Log in</Link>}
      </div>
    </header>
  );
}
