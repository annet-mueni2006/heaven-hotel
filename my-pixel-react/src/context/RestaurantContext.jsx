import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cancelOrder as cancelOrderRequest,
  clearSession,
  createStaff,
  createOrder as createOrderRequest,
  deleteMenuItem,
  getMenu,
  getStaff,
  loadCurrentUser,
  login as loginRequest,
  rateOrderItem,
  register as registerRequest,
  requestPayment,
  saveMenuItem,
  saveSession,
  setChefActive,
  setMenuItemAvailability,
  setOrderStatus,
  updateProfile as updateProfileRequest,
} from "../services/restaurantApi";
import { readStored } from "../services/restaurantStore";
import { RestaurantContext } from "./restaurantContextValue";

const CART_KEY = "heaven-hotel-cart";
const SESSION_KEY = "heaven-hotel-session";
const TABLE_KEY = "heaven-hotel-table";
const WAITER_CALLS_KEY = "heaven-hotel-waiter-calls";

function writeStored(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function loadSession() {
  const session = readStored(SESSION_KEY, null);
  return session?.access && session?.refresh && session?.user ? session.user : null;
}

function loadTableNumber() {
  const queryTable = new URLSearchParams(window.location.search).get("table");
  return queryTable || readStored(TABLE_KEY, "");
}

export function RestaurantProvider({ children }) {
  const [user, setUser] = useState(loadSession);
  const [cart, setCart] = useState(() => readStored(CART_KEY, []));
  const [menu, setMenu] = useState([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [menuError, setMenuError] = useState("");
  const [staff, setStaff] = useState([]);
  const [tableNumber, setTableNumberState] = useState(loadTableNumber);
  const [toast, setToast] = useState(null);
  const toastTimer = useRef(null);

  useEffect(() => {
    writeStored(CART_KEY, cart);
  }, [cart]);

  const setTableNumber = useCallback((value) => {
    setTableNumberState(value);
    writeStored(TABLE_KEY, value);
  }, []);

  const notify = useCallback((message, type = "success") => {
    setToast({ message, type });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  const refreshMenu = useCallback(async () => {
    setMenuLoading(true);
    try {
      setMenu(await getMenu());
      setMenuError("");
    } catch (issue) {
      setMenuError(issue.message);
      throw issue;
    } finally {
      setMenuLoading(false);
    }
  }, []);

  const refreshStaff = useCallback(async () => {
    setStaff(await getStaff());
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => refreshMenu().catch(() => {}), 0);
    return () => window.clearTimeout(timer);
  }, [refreshMenu, user?.role]);

  useEffect(() => {
    let active = true;
    if (readStored(SESSION_KEY, null)?.access) {
      loadCurrentUser().then((profile) => {
        if (active && profile) setUser(profile);
      }).catch((issue) => {
        if (active) {
          clearSession();
          setUser(null);
          notify(issue.message, "error");
        }
      });
    }
    return () => { active = false; };
  }, [notify]);

  useEffect(() => {
    function expireSession() {
      clearSession();
      setUser(null);
      setStaff([]);
    }
    window.addEventListener("heaven-hotel-auth-expired", expireSession);
    return () => window.removeEventListener("heaven-hotel-auth-expired", expireSession);
  }, []);

  useEffect(() => {
    if (user?.role !== "manager") return;
    const timer = window.setTimeout(() => {
      refreshStaff().catch((issue) => notify(issue.message, "error"));
    }, 0);
    return () => window.clearTimeout(timer);
  }, [user, refreshStaff, notify]);

  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  const soldOutItems = useMemo(() => menu.filter((dish) => !dish.is_available).map((dish) => dish.id), [menu]);

  const addToCart = useCallback((dish) => {
    const currentDish = menu.find((item) => item.id === dish.id);
    if (!currentDish) {
      notify(`${dish.name} is no longer on the menu`, "error");
      return;
    }
    if (!currentDish.is_available) {
      notify(`${dish.name} is sold out right now`, "error");
      return;
    }
    setCart((items) => {
      const current = items.find((item) => item.id === currentDish.id);
      return current
        ? items.map((item) => item.id === currentDish.id ? { ...item, quantity: item.quantity + 1 } : item)
        : [...items, { ...currentDish, quantity: 1 }];
    });
    notify(`${dish.name} added to your cart`);
  }, [menu, notify]);

  const changeQuantity = useCallback((id, delta) => {
    setCart((items) => items
      .map((item) => item.id === id ? { ...item, quantity: item.quantity + delta } : item)
      .filter((item) => item.quantity > 0));
  }, []);

  const removeFromCart = useCallback((id) => {
    setCart((items) => items.filter((item) => item.id !== id));
  }, []);

  const login = useCallback(async (email, password) => {
    const profile = await loginRequest(email, password);
    setUser(profile);
    return profile;
  }, []);

  const register = useCallback(async (name, email, password) => {
    const profile = await registerRequest(name, email, password);
    setUser(profile);
    return profile;
  }, []);

  const logout = useCallback(() => {
    clearSession();
    setUser(null);
    setStaff([]);
  }, []);

  const createOrder = useCallback(async (table, notes = "") => {
    if (!user || user.role !== "customer") throw new Error("Please sign in as a customer before placing an order.");
    if (cart.length === 0) throw new Error("Your cart is empty.");
    const unavailable = cart.filter((item) => !menu.some((dish) => dish.id === item.id && dish.is_available));
    if (unavailable.length) {
      throw new Error(`${unavailable.map((item) => item.name).join(", ")} are sold out or no longer on the menu. Remove them from your cart to continue.`);
    }
    const order = await createOrderRequest({
      tableNumber: String(table),
      notes: notes.trim(),
      phone: user.phone || "",
      items: cart,
    });
    setCart([]);
    return order;
  }, [cart, menu, user]);

  const addOrderToCart = useCallback((items) => {
    if (!Array.isArray(items) || items.length === 0) throw new Error("This order has no dishes to reorder.");
    const normalized = items.map((item) => {
      const menuItem = menu.find((dish) => dish.id === Number(item.id));
      if (!menuItem || !menuItem.is_available) {
        throw new Error(`${item.name} is sold out or no longer on the menu.`);
      }
      return { ...menuItem, quantity: item.quantity || 1 };
    });
    setCart((current) => normalized.reduce((cartItems, item) => {
      const existing = cartItems.find((cartItem) => cartItem.id === item.id);
      return existing
        ? cartItems.map((cartItem) => cartItem.id === item.id
          ? { ...cartItem, quantity: cartItem.quantity + item.quantity }
          : cartItem)
        : [...cartItems, item];
    }, current));
    notify("Your previous dishes are back in your cart");
  }, [menu, notify]);

  const toggleDishAvailability = useCallback(async (dishId) => {
    const dish = menu.find((item) => item.id === dishId);
    if (!dish) throw new Error("That dish is not on the menu.");
    const updated = await setMenuItemAvailability(dish);
    setMenu((items) => items.map((item) => item.id === updated.id ? updated : item));
    notify(`${dish.name} ${updated.is_available ? "is available again" : "marked sold out"}`);
  }, [menu, notify]);

  const saveDish = useCallback(async (dish) => {
    const name = dish.name.trim();
    const category = dish.category.trim();
    const description = dish.description.trim();
    const price = Number(dish.price);
    if (name.length < 2) throw new Error("Enter a dish name with at least 2 characters.");
    if (!category) throw new Error("Choose a menu category.");
    if (!description) throw new Error("Add a short dish description.");
    if (!Number.isFinite(price) || price <= 0) throw new Error("Enter a price greater than zero.");
    if (dish.id && !menu.some((item) => item.id === Number(dish.id))) throw new Error("That dish is no longer on the menu.");
    const savedDish = await saveMenuItem({ ...dish, id: dish.id ? Number(dish.id) : undefined, name, category, description, price });
    setMenu((items) => dish.id
      ? items.map((item) => item.id === savedDish.id ? savedDish : item)
      : [...items, savedDish].sort((first, second) => first.category.localeCompare(second.category) || first.name.localeCompare(second.name)));
    notify(dish.id ? `${name} updated` : `${name} added to the menu`);
    return savedDish;
  }, [menu, notify]);

  const deleteDish = useCallback(async (dishId) => {
    const dish = menu.find((item) => item.id === dishId);
    if (!dish) throw new Error("That dish is no longer on the menu.");
    await deleteMenuItem(dishId);
    setMenu((items) => items.filter((item) => item.id !== dishId));
    notify(`${dish.name} removed from the menu`);
  }, [menu, notify]);

  const createStaffAccount = useCallback(async (name, email, password, role) => {
    if (name.trim().length < 2) throw new Error("Enter a staff name with at least 2 characters.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error("Enter a valid email address.");
    if (password.length < 8) throw new Error("Use a password with at least 8 characters.");
    if (!["kitchen", "manager"].includes(role)) throw new Error("Choose a valid staff role.");
    await createStaff(name, email, password, role);
    await refreshStaff();
    notify(`${role === "kitchen" ? "Kitchen chef" : "Manager"} account created for ${name.trim()}`);
  }, [notify, refreshStaff]);

  const setStaffActive = useCallback(async (staffId, active) => {
    await setChefActive(staffId, active);
    await refreshStaff();
    notify(active ? "Staff account reactivated" : "Staff account deactivated");
  }, [notify, refreshStaff]);

  const updateProfile = useCallback(async (name, phone) => {
    if (!user || user.role !== "customer") throw new Error("Sign in as a customer to update your profile.");
    const cleanedName = name.trim();
    const cleanedPhone = phone.trim();
    if (cleanedName.length < 2) throw new Error("Enter a name with at least 2 characters.");
    if (cleanedPhone && !/^(?:\+?254|0)(?:7|1)\d{8}$/.test(cleanedPhone.replace(/[\s()-]/g, ""))) {
      throw new Error("Enter a valid Kenyan mobile number, such as 0712 345 678.");
    }
    const profile = await updateProfileRequest({ name: cleanedName, phone: cleanedPhone });
    setUser(profile);
    const session = readStored(SESSION_KEY, null);
    if (session) saveSession({ ...session, user: profile });
    notify("Your profile has been saved");
  }, [notify, user]);

  const cancelOrder = useCallback(async (orderId) => {
    if (!user || user.role !== "customer") throw new Error("Sign in as a customer to cancel an order.");
    await cancelOrderRequest(orderId);
    notify("Your order has been cancelled");
  }, [notify, user]);

  const rateDish = useCallback(async (orderId, itemId, rating) => {
    if (!user || user.role !== "customer") throw new Error("Sign in as a customer to rate a dish.");
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new Error("Choose a rating from 1 to 5.");
    await rateOrderItem(orderId, itemId, rating);
    notify("Thanks for rating your dish");
  }, [notify, user]);

  const callWaiter = useCallback((table) => {
    if (!table) throw new Error("Add your table number before requesting a waiter.");
    const calls = readStored(WAITER_CALLS_KEY, []);
    writeStored(WAITER_CALLS_KEY, [...calls, { table: String(table), customerId: user?.id || "", createdAt: new Date().toISOString() }]);
    notify(`Waiter request noted for Table ${table} (demo only)`);
  }, [notify, user]);

  const updatePayment = useCallback(async (orderId, phone) => {
    await requestPayment(orderId, phone);
  }, []);

  const updateOrderStatus = useCallback(async (orderId, status) => {
    await setOrderStatus(orderId, status);
  }, []);

  const inactiveStaff = useMemo(() => staff.filter((account) => !account.is_active).map((account) => account.id), [staff]);
  const value = useMemo(() => ({
    user, cart, menuItems: menu, menuLoading, menuError, refreshMenu, soldOutItems, staffAccounts: staff, inactiveStaff,
    tableNumber, toast, notify, addToCart, addOrderToCart, toggleDishAvailability, saveDish, deleteDish,
    createStaffAccount, setStaffActive, changeQuantity, removeFromCart, setTableNumber, login, register,
    logout, createOrder, updateProfile, cancelOrder, rateDish, callWaiter, updatePayment, updateOrderStatus,
  }), [
    user, cart, menu, menuLoading, menuError, refreshMenu, soldOutItems, staff, inactiveStaff, tableNumber, toast,
    notify, addToCart, addOrderToCart, toggleDishAvailability, saveDish, deleteDish, createStaffAccount,
    setStaffActive, changeQuantity, removeFromCart, setTableNumber, login, register, logout, createOrder,
    updateProfile, cancelOrder, rateDish, callWaiter, updatePayment, updateOrderStatus,
  ]);

  return <RestaurantContext.Provider value={value}>{children}</RestaurantContext.Provider>;
}
