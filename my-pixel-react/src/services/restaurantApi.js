const SESSION_KEY = "heaven-hotel-session";
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api").replace(/\/+$/, "");
let refreshRequest;

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

export function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

function formatError(payload, statusCode) {
  if (typeof payload === "string") return payload;
  if (payload && typeof payload === "object") {
    if (typeof payload.detail === "string") return payload.detail;
    const messages = Object.entries(payload).flatMap(([field, value]) => {
      const entries = Array.isArray(value) ? value : [value];
      return entries.filter((entry) => typeof entry === "string")
        .map((entry) => field === "non_field_errors" ? entry : `${field}: ${entry}`);
    });
    if (messages.length) return messages.join(" ");
  }
  return `Request failed (${statusCode}). Please try again.`;
}

async function refreshAccessToken() {
  if (refreshRequest) return refreshRequest;
  const session = readSession();
  if (!session?.refresh) throw new Error("Your session has expired. Please sign in again.");
  refreshRequest = fetch(`${API_BASE_URL}/auth/token/refresh/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refresh: session.refresh }),
  }).then(async (response) => {
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.access) {
      clearSession();
      window.dispatchEvent(new Event("heaven-hotel-auth-expired"));
      throw new Error("Your session has expired. Please sign in again.");
    }
    saveSession({ ...session, access: payload.access });
    return payload.access;
  }).finally(() => {
    refreshRequest = undefined;
  });
  return refreshRequest;
}

async function request(path, { method = "GET", body, token, retry = true, responseType, anonymous = false } = {}) {
  const session = anonymous ? null : readSession();
  const accessToken = token || session?.access;
  const headers = { Accept: "application/json" };
  const isFormData = body instanceof FormData;
  if (body !== undefined && !isFormData) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : isFormData ? body : JSON.stringify(body),
  });
  if (response.status === 401 && retry && session?.refresh && !path.includes("/auth/")) {
    const refreshedToken = await refreshAccessToken();
    return request(path, { method, body, token: refreshedToken, retry: false, responseType });
  }
  if (response.ok && responseType === "blob") return response.blob();
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new Error(formatError(payload, response.status));
  return payload;
}

export function normalizeProfile(profile) {
  return {
    id: profile.id,
    email: profile.email,
    name: profile.name,
    phone: profile.phone || "",
    role: profile.role || (profile.is_staff ? "manager" : "customer"),
  };
}

export function normalizeMenuItem(item) {
  return {
    ...item,
    id: Number(item.id),
    price: Number(item.price),
    rating: item.rating || "New",
    badge: item.badge || "",
    is_available: Boolean(item.is_available),
  };
}

export function normalizeOrder(order) {
  return {
    id: String(order.id),
    customerId: order.customer,
    customerName: order.customer_name,
    tableNumber: order.table_number,
    notes: order.notes || "",
    status: order.status,
    paymentStatus: order.payment_status,
    phone: order.phone || "",
    total: Number(order.total),
    createdAt: order.created_at,
    preparingAt: order.started_at || order.preparing_at,
    readyAt: order.ready_at,
    servedAt: order.served_at,
    items: order.items.map((item) => ({
      id: item.menu_item ?? `order-item-${item.id}`,
      orderItemId: item.id,
      name: item.item_name,
      price: Number(item.unit_price),
      quantity: item.quantity,
      rating: item.rating,
    })),
  };
}

function listFrom(payload) {
  return Array.isArray(payload) ? payload : payload?.results || [];
}

export async function login(email, password) {
  const tokens = await request("/auth/token/", {
    method: "POST",
    body: { email: email.trim().toLowerCase(), password },
  });
  const profile = normalizeProfile(await request("/me/", { token: tokens.access }));
  const session = { access: tokens.access, refresh: tokens.refresh, user: profile };
  saveSession(session);
  return profile;
}

export async function register(name, email, password) {
  const result = await request("/auth/register/", {
    method: "POST",
    body: { name: name.trim(), email: email.trim().toLowerCase(), password },
  });
  const profile = normalizeProfile(result);
  saveSession({ access: result.access, refresh: result.refresh, user: profile });
  return profile;
}

export async function requestPasswordReset(email) {
  return request("/auth/password-reset/", {
    method: "POST",
    body: { email: email.trim().toLowerCase() },
    anonymous: true,
  });
}

export async function confirmPasswordReset(uid, token, newPassword) {
  return request("/auth/password-reset/confirm/", {
    method: "POST",
    body: { uid, token, new_password: newPassword },
    anonymous: true,
  });
}

export async function loadCurrentUser() {
  const session = readSession();
  if (!session?.access || !session?.refresh) return null;
  const profile = normalizeProfile(await request("/me/"));
  saveSession({ ...readSession(), user: profile });
  return profile;
}

export async function getMenu() {
  const session = readSession();
  const includeUnavailable = ["kitchen", "manager"].includes(session?.user?.role);
  return listFrom(await request(`/menu/${includeUnavailable ? "?include_unavailable=true" : ""}`)).map(normalizeMenuItem);
}

export async function getOrders() {
  return listFrom(await request("/orders/")).map(normalizeOrder);
}

export async function getManagerStats() {
  return request("/stats/");
}

export async function getSalesCsv() {
  return request("/reports/sales.csv", { responseType: "blob" });
}

export async function getPayments() {
  return listFrom(await request("/payments/")).map((payment) => ({
    id: payment.id,
    orderId: String(payment.order_id),
    phone: payment.phone,
    amount: Number(payment.amount),
    receipt: payment.mpesa_receipt,
    status: payment.status,
    checkoutRequestId: payment.checkout_request_id,
    createdAt: payment.created_at,
  }));
}

export async function createOrder({ tableNumber, notes, phone, items }) {
  return normalizeOrder(await request("/orders/", {
    method: "POST",
    body: {
      table_number: tableNumber,
      notes,
      phone,
      items: items.map((item) => ({ menu_item: Number(item.id), quantity: item.quantity })),
    },
  }));
}

export async function setOrderStatus(orderId, status) {
  return normalizeOrder(await request(`/orders/${orderId}/set_status/`, {
    method: "POST",
    body: { status },
  }));
}

export async function cancelOrder(orderId) {
  return normalizeOrder(await request(`/orders/${orderId}/cancel/`, { method: "POST", body: {} }));
}

export async function requestPayment(orderId, phone) {
  const result = await request("/payments/mpesa/", {
    method: "POST",
    body: { order_id: Number(orderId), phone },
  });
  return normalizeOrder(result.order);
}

export async function rateOrderItem(orderId, itemId, rating) {
  return request(`/orders/${orderId}/items/${itemId}/rating/`, {
    method: "POST",
    body: { rating },
  });
}

export async function updateProfile(profile) {
  return normalizeProfile(await request("/me/", {
    method: "PATCH",
    body: { name: profile.name, phone: profile.phone },
  }));
}

export async function saveMenuItem(item) {
  const body = {
    name: item.name,
    category: item.category,
    description: item.description,
    price: item.price,
    is_available: item.is_available ?? true,
  };
  if (item.image?.startsWith("data:image/")) {
    const [metadata, encoded] = item.image.split(",", 2);
    const mimeType = metadata.match(/^data:(image\/(?:jpeg|png|webp));base64$/)?.[1];
    if (!mimeType || !encoded) throw new Error("Choose a valid JPEG, PNG, or WebP image.");
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.split("/")[1];
    const formData = new FormData();
    Object.entries(body).forEach(([key, value]) => formData.append(key, String(value)));
    formData.append("image_upload", new File([bytes], `menu-photo.${extension}`, { type: mimeType }));
    const path = item.id ? `/menu/${item.id}/` : "/menu/";
    return normalizeMenuItem(await request(path, {
      method: item.id ? "PATCH" : "POST",
      body: formData,
    }));
  }
  const path = item.id ? `/menu/${item.id}/` : "/menu/";
  return normalizeMenuItem(await request(path, {
    method: item.id ? "PATCH" : "POST",
    body,
  }));
}

export async function deleteMenuItem(itemId) {
  await request(`/menu/${itemId}/`, { method: "DELETE" });
}

export async function setMenuItemAvailability(item) {
  return normalizeMenuItem(await request(`/menu/${item.id}/toggle/`, {
    method: "POST",
    body: {},
  }));
}

export async function getStaff() {
  return listFrom(await request("/staff/"));
}

export async function createStaff(name, email, password, role) {
  return request("/staff/", {
    method: "POST",
    body: { name: name.trim(), email: email.trim().toLowerCase(), password, role },
  });
}

export async function setChefActive(staffId, isActive) {
  return request(`/staff/${staffId}/`, {
    method: "PATCH",
    body: { is_active: isActive },
  });
}
