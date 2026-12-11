import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { RestaurantProvider } from "./context/RestaurantContext.jsx";
import { useRestaurant } from "./context/useRestaurant.js";
import Navbar from "./components/Navbar";
import "./App.css";

const COPYRIGHT_YEAR = new Date().getFullYear();
const Home = lazy(() => import("./pages/Home.jsx"));
const Menu = lazy(() => import("./pages/Menu.jsx"));
const Cart = lazy(() => import("./pages/Cart.jsx"));
const Auth = lazy(() => import("./pages/Auth.jsx"));
const PasswordResetRequest = lazy(() => import("./pages/PasswordReset.jsx").then((module) => ({ default: module.PasswordResetRequest })));
const PasswordResetConfirm = lazy(() => import("./pages/PasswordReset.jsx").then((module) => ({ default: module.PasswordResetConfirm })));
const Dashboard = lazy(() => import("./pages/RestaurantPages.jsx").then((module) => ({ default: module.Dashboard })));
const Kitchen = lazy(() => import("./pages/RestaurantPages.jsx").then((module) => ({ default: module.Kitchen })));
const MyOrders = lazy(() => import("./pages/RestaurantPages.jsx").then((module) => ({ default: module.MyOrders })));
const NotFound = lazy(() => import("./pages/RestaurantPages.jsx").then((module) => ({ default: module.NotFound })));
const Payment = lazy(() => import("./pages/RestaurantPages.jsx").then((module) => ({ default: module.Payment })));
const TrackOrder = lazy(() => import("./pages/RestaurantPages.jsx").then((module) => ({ default: module.TrackOrder })));

function ProtectedRoute({ roles, children }) {
  const { user } = useRestaurant();
  const location = useLocation();

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (!roles.includes(user.role)) {
    return <Navigate to={user.role === "manager" ? "/dashboard" : "/menu"} replace />;
  }
  return children;
}

function Toast() {
  const { toast } = useRestaurant();
  if (!toast) return null;
  return <div className={`toast toast-${toast.type}`} role="status">{toast.message}</div>;
}

function AppLayout() {
  const { user } = useRestaurant();

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <Navbar />
      <div id="main-content" tabIndex={-1}>
        <Suspense fallback={<div className="route-loading" role="status">Loading page…</div>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/menu" element={<Menu />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/login" element={<Auth />} />
            <Route path="/register" element={<Auth register />} />
            <Route path="/forgot-password" element={<PasswordResetRequest />} />
            <Route path="/reset-password/confirm/:uid/:token" element={<PasswordResetConfirm />} />
            <Route path="/my-orders" element={<ProtectedRoute roles={["customer"]}><MyOrders /></ProtectedRoute>} />
            <Route path="/track/:orderId" element={<ProtectedRoute roles={["customer"]}><TrackOrder /></ProtectedRoute>} />
            <Route path="/payment/:orderId" element={<ProtectedRoute roles={["customer"]}><Payment /></ProtectedRoute>} />
            <Route path="/kitchen" element={<ProtectedRoute roles={["kitchen"]}><Kitchen /></ProtectedRoute>} />
            <Route path="/dashboard" element={<ProtectedRoute roles={["manager"]}><Dashboard /></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
        </Suspense>
      </div>
      <footer className="site-footer">
        <div className="footer-main">
          <div className="footer-brand">
            <Link to="/" className="footer-brand-link" aria-label="Heaven Hotel home">
              <span className="brand-mark">H</span>
              <span className="footer-brand-name">heavenhotel<small>GOOD FOOD. GOOD MOOD.</small></span>
            </Link>
            <p>Thoughtfully prepared dishes and warm hospitality in Nairobi.</p>
          </div>
          <div className="footer-link-group">
            <h2>Explore</h2>
            <nav aria-label="Footer explore links">
              <Link to="/">Home</Link>
              <Link to="/menu">Menu</Link>
              <Link to="/cart">Your cart</Link>
            </nav>
          </div>
          <div className="footer-link-group">
            <h2>Your account</h2>
            <nav aria-label="Footer account links">
              {user?.role === "customer" && <Link to="/my-orders">My orders</Link>}
              {user?.role === "manager" && <Link to="/dashboard">Manager dashboard</Link>}
              {user?.role === "kitchen" && <Link to="/kitchen">Kitchen dashboard</Link>}
              {!user && (
                <>
                  <Link to="/login">Log in</Link>
                  <Link to="/register">Create an account</Link>
                </>
              )}
            </nav>
          </div>
          <div className="footer-order">
            <h2>Ready to order?</h2>
            <p>Find something delicious and send your order straight to our kitchen.</p>
            <Link className="footer-order-link" to="/menu">Explore the menu <span aria-hidden="true">→</span></Link>
          </div>
        </div>
        <div className="footer-bottom">
          <span>© {COPYRIGHT_YEAR} Heaven Hotel. All rights reserved.</span>
          <span>Made with care in Nairobi · Fresh food, lovely moments.</span>
        </div>
      </footer>
      <Toast />
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <RestaurantProvider>
        <AppLayout />
      </RestaurantProvider>
    </BrowserRouter>
  );
}
