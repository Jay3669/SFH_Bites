import { clearRefreshToken, clearToken, saveRefreshToken, saveToken } from "./storage";

export type FoodType = "VEG" | "NON_VEG" | "EGG" | string;

export interface MenuItem {
  id: number | string;
  name: string;
  description?: string | null;
  price: number;
  categoryId: number | string;
  foodType?: FoodType | null;
  imageUrl?: string | null;
  variantName?: string | null;
  recommended?: boolean;
  bestseller?: boolean;
  special?: boolean;
  customizations?: Array<{ name: string; price: number }>;
  available: boolean;
}

export interface MenuCategory {
  id: number | string;
  name: string;
  items: MenuItem[];
}

export interface UpiConfig {
  id?: string | null;
  qrImageUrl?: string | null;
  instructions?: string | null;
}

export interface CustomerConfig {
  brandName: string;
  logoUrl?: string | null;
  orderingEnabled: boolean;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  paymentMethods: {
    payAtRestaurant: boolean;
    cashOnDelivery: boolean;
    upi: boolean;
  };
  upi: UpiConfig | null;
  fees: {
    taxRate: number;
    discountPercent: number;
    deliveryCharge: number;
    minimumOrder: number;
  };
}

export interface CustomerUser {
  id?: number | string;
  first_name?: string;
  last_name?: string;
  name?: string;
  email?: string | null;
  phone_number?: string | null;
  birth_date?: string | null;
  [key: string]: unknown;
}

export interface Address {
  id: number | string;
  label: string;
  address_type?: "home" | "work" | "other";
  recipient_name: string;
  phone_number: string;
  address_line_1: string;
  address_line_2?: string | null;
  building_name?: string | null;
  landmark?: string | null;
  area?: string | null;
  district?: string | null;
  city: string;
  state: string;
  country?: string;
  postal_code: string;
  latitude: number;
  longitude: number;
  location_accuracy?: number | null;
  location_timestamp?: string | null;
  is_default: boolean;
  [key: string]: unknown;
}

export interface OrderLine {
  menuItemId?: number | string;
  name?: string;
  quantity: number;
  price?: number;
  subtotal?: number;
  tax?: number;
  total?: number;
  [key: string]: unknown;
}

export interface CustomerOrder {
  id: number | string;
  orderNumber?: string;
  orderStatus?: string;
  paymentStatus?: string;
  paymentMethod?: string;
  fulfillmentType?: "pickup" | "delivery";
  totalAmount?: number;
  subtotal?: number;
  discountAmount?: number;
  taxAmount?: number;
  deliveryCharge?: number;
  deliveryDiscountAmount?: number;
  welcomeOffer?: { id: string; name: string } | null;
  amountDue?: number;
  deliveryAddress?: Record<string, unknown> | null;
  createdAt?: string;
  items?: OrderLine[];
  [key: string]: unknown;
}

export interface CustomerNotification {
  id: number | string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  severity: string;
  is_read: boolean;
  created_at: string;
}

export interface HomeBanner {
  id: string;
  title: string;
  campaignType: "festival" | "offer" | "weekend" | "combo" | "new_offers" | "user_offers" | "custom";
  customTypeLabel?: string | null;
  altText?: string | null;
  imageUrl: string;
  mobileImageUrl?: string | null;
  displayOrder: number;
}

export interface PromotionalCampaign {
  id: string;
  name: string;
  description: string;
  code: string | null;
  campaign_type: "weekly" | "monthly" | "preorder" | "customer" | "festival" | "birthday";
  status: "draft" | "scheduled" | "active" | "paused" | "inactive";
  starts_at: string;
  ends_at: string;
  timezone: string;
  pause_reason: string | null;
  is_collected?: boolean;
  isCollected?: boolean;
  configuration: {
    weekdays?: number[];
    startTime?: string;
    endTime?: string;
    categoryIds?: Array<string | number>;
    menuItemIds?: Array<string | number>;
    minimumQuantity?: number;
    minimumOrderAmount?: number;
    discountType?: "percentage" | "fixed";
    discountValue?: number;
    maximumDiscount?: number | null;
    minAdvanceBookingHours?: number;
    maxAdvanceBookingDays?: number | null;
    fulfillmentTypes?: Array<"pickup" | "delivery">;
    [key: string]: unknown;
  };
}

export interface CustomerHomeBanners {
  defaultBannerEnabled: boolean;
  banners: HomeBanner[];
}

const BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL || "https://sfh-api-yadp.onrender.com"
).replace(/\/+$/, "");

export class ApiError extends Error {
  statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "ApiError";
    this.statusCode = statusCode;
  }
}

let token: string | null = null;
let refreshToken: string | null = null;
let refreshPromise: Promise<void> | null = null;
let authExpiredHandler: (() => void) | null = null;

const SESSION_EXPIRED_MESSAGE = "Your session expired. Please sign in again.";

export function setApiToken(value: string | null) {
  token = value;
}

export function setApiRefreshToken(value: string | null) {
  refreshToken = value;
}

export function setApiAuthExpiredHandler(handler: (() => void) | null) {
  authExpiredHandler = handler;
}

type ApiEnvelope<T> = {
  success?: boolean;
  statusCode?: number;
  message?: string;
  data?: T;
};

async function send<T>(
  path: string,
  options: RequestInit,
  accessToken: string | null,
): Promise<{ response: Response; payload: ApiEnvelope<T> }> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (options.body) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  if (options.headers && !(options.headers instanceof Headers)) {
    Object.assign(headers, options.headers);
  }

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
    });
  } catch {
    throw new ApiError("Could not reach Surya Food Hub. Check your connection and try again.");
  }

  let payload: ApiEnvelope<T>;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError(`The server returned an unreadable response (${response.status}).`, response.status);
  }
  return { response, payload };
}

function unwrap<T>(result: { response: Response; payload: ApiEnvelope<T> }): T {
  const { response, payload } = result;
  if (!response.ok || payload.success === false) {
    throw new ApiError(payload.message || `Request failed (${response.status}).`, payload.statusCode ?? response.status);
  }
  if (!("data" in payload)) {
    throw new ApiError(payload.message || "The server response did not include data.", response.status);
  }
  return payload.data as T;
}

async function expireSession() {
  token = null;
  refreshToken = null;
  await Promise.all([clearToken(), clearRefreshToken()]);
  authExpiredHandler?.();
}

async function refreshAccessToken(): Promise<void> {
  if (!refreshToken) {
    await expireSession();
    throw new ApiError(SESSION_EXPIRED_MESSAGE, 401);
  }
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const result = await send<{ token: string; refreshToken: string }>(
        "/api/auth/refresh",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshToken }),
        },
        null,
      );
      if (result.response.status === 401) {
        await expireSession();
        throw new ApiError(SESSION_EXPIRED_MESSAGE, 401);
      }
      const tokens = unwrap(result);
      token = tokens.token;
      refreshToken = tokens.refreshToken;
      await Promise.all([saveToken(token), saveRefreshToken(refreshToken)]);
    })();
  }

  const pendingRefresh = refreshPromise;
  try {
    await pendingRefresh;
  } finally {
    if (refreshPromise === pendingRefresh) refreshPromise = null;
  }
}

function canRefreshFor(path: string) {
  return ![
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/customer/register",
    "/api/auth/refresh",
    "/api/auth/forgot-password",
  ].includes(path);
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  if (!BASE_URL) {
    throw new ApiError("The service URL is not configured. Set EXPO_PUBLIC_API_URL and restart the app.");
  }

  let result = await send<T>(path, options, token);
  if (result.response.status === 401 && token && canRefreshFor(path)) {
    await refreshAccessToken();
    result = await send<T>(path, options, token);
    if (result.response.status === 401) {
      await expireSession();
      throw new ApiError(SESSION_EXPIRED_MESSAGE, 401);
    }
  }
  return unwrap(result);
}

const json = (method: string, body?: unknown): RequestInit => ({
  method,
  ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
});

export const api = {
  config: () => request<CustomerConfig>("/api/customer/config"),
  homeBanners: () => request<CustomerHomeBanners>("/api/customer/home-banners"),
  promotionalCampaigns: () =>
    request<{ campaigns: PromotionalCampaign[] }>("/api/promotions/offers"),
  customerPromotionalCampaigns: () =>
    request<{
      campaigns: PromotionalCampaign[];
      membership: { tier: string | null; qualifyingOrders: number; qualifyingSpend: number; segments: string[] };
    }>("/api/promotions/customer"),
  collectPromotionalCampaign: (campaignId: PromotionalCampaign["id"]) =>
    request<{ campaignId: string; isCollected: boolean }>(
      "/api/promotions/customer/collect",
      json("POST", { campaignId }),
    ),
  validatePromotionalCampaign: (body: {
    code: string;
    scheduledAt?: string | null;
    fulfillmentType: "pickup" | "delivery";
    addressId?: Address["id"];
    items: { menuItemId: MenuItem["id"]; quantity: number }[];
  }) => request<{ eligible: boolean; reason: string | null; discountAmount: number; code: string }>(
    "/api/promotions/customer/validate",
    json("POST", body),
  ),
  validateWelcomeOffer: (body: {
    campaignId?: string;
    otherCampaignCode?: string;
    scheduledAt?: string | null;
    fulfillmentType: "pickup" | "delivery";
    addressId?: Address["id"];
    items: { menuItemId: MenuItem["id"]; quantity: number }[];
  }) => request<{
    eligible: boolean;
    reason: string | null;
    campaignId: string | null;
    name: string | null;
    discountAmount: number;
    discountTarget: "order_subtotal" | "delivery_fee" | null;
    allowWithGeneralDiscount: boolean;
    message: string | null;
  }>("/api/promotions/customer/welcome-offers/validate", json("POST", body)),
  welcomeOffers: () => request<{
    offers: Array<{ id: string; name: string; description: string; eligible: boolean; reason: string | null }>;
    eligibility: { eligible: boolean; reason: string | null };
  }>("/api/promotions/customer/welcome-offers"),
  menu: () => request<{ categories: MenuCategory[] }>("/api/customer/menu"),
  register: (body: {
    first_name: string;
    last_name?: string | null;
    email?: string;
    phone_number?: string;
    birth_date?: string | null;
    password: string;
  }) => request<{ token: string; refreshToken: string; user: CustomerUser }>("/api/auth/customer/register", json("POST", body)),
  login: (body: { identifier: string; password: string }) =>
    request<{ token: string; refreshToken: string; user: CustomerUser }>("/api/auth/login", json("POST", body)),
  profile: () => request<CustomerUser>("/api/customer/profile"),
  updateProfile: (body: {
    first_name: string;
    last_name: string | null;
    email: string | null;
    phone_number: string | null;
    birth_date?: string | null;
  }) =>
    request<CustomerUser>("/api/customer/profile", json("PUT", body)),
  addresses: () => request<{ addresses: Address[] }>("/api/customer/addresses"),
  cart: () => request<{ items: { menuItemId: string; quantity: number }[] }>("/api/customer/cart"),
  updateCart: (
    items: { menuItemId: MenuItem["id"]; quantity: number }[],
    options?: { fulfillmentType?: "pickup" | "delivery"; addressId?: Address["id"] },
  ) =>
    request<{ items: { menuItemId: string | number; quantity: number }[] }>(
      "/api/customer/cart",
      json("PUT", { items, ...options }),
    ),
  createAddress: (body: Omit<Address, "id">) =>
    request<Address>("/api/customer/addresses", json("POST", body)),
  updateAddress: (id: Address["id"], body: Omit<Address, "id">) =>
    request<Address>(`/api/customer/addresses/${encodeURIComponent(id)}`, json("PUT", body)),
  setDefaultAddress: (id: Address["id"]) =>
    request<{ id: string }>(`/api/customer/addresses/${encodeURIComponent(id)}/default`, json("PATCH", {})),
  deleteAddress: (id: Address["id"]) =>
    request<unknown>(`/api/customer/addresses/${encodeURIComponent(id)}`, json("DELETE")),
  detectLocation: (body: { latitude: number; longitude: number; accuracy?: number; timestamp?: string }) =>
    request<{ guestSessionId: string; coordinates: Record<string, unknown>; address: Record<string, unknown> | null }>(
      "/api/customer/location/detect",
      json("POST", body),
    ),
  deliveryAvailability: (latitude: number, longitude: number) =>
    request<{ available: boolean; branch: Record<string, unknown> | null }>(
      `/api/customer/delivery/availability?latitude=${encodeURIComponent(latitude)}&longitude=${encodeURIComponent(longitude)}`,
    ),
  searchAddress: (query: string) =>
    request<{ results: Array<{ label: string; latitude: number; longitude: number }> }>(
      `/api/customer/location/search?q=${encodeURIComponent(query)}`,
    ),
  orders: () => request<{ orders: CustomerOrder[] }>("/api/customer/orders"),
  order: (id: CustomerOrder["id"]) =>
    request<{ order: CustomerOrder }>(`/api/customer/orders/${encodeURIComponent(id)}`),
  createOrder: (body: {
    fulfillmentType: "pickup" | "delivery";
    paymentMethod: "pay_at_restaurant" | "cash_on_delivery" | "upi";
    addressId?: Address["id"];
    deliveryInstructions?: string;
    scheduledAt?: string | null;
    campaignCode?: string;
    welcomeCampaignId?: string;
    items: { menuItemId: MenuItem["id"]; quantity: number }[];
    idempotencyKey: string;
  }) => request<{ order: CustomerOrder }>("/api/customer/orders", json("POST", body)),
  uploadPaymentProof: (
    id: CustomerOrder["id"],
    body: { transactionReference?: string; contentType: "image/jpeg" | "image/png" | "image/webp"; imageBase64: string },
  ) => request<{ orderId: string; paymentStatus: "PENDING_VERIFICATION" }>(
    `/api/customer/orders/${encodeURIComponent(id)}/payment-proof`,
    json("POST", body),
  ),
  cancelOrder: (id: CustomerOrder["id"]) =>
    request<Record<string, never>>(`/api/customer/orders/${encodeURIComponent(id)}/cancel`, json("POST")),
  notifications: () =>
    request<{ notifications: CustomerNotification[]; unreadCount: number }>("/api/notifications?limit=50"),
  markNotificationRead: (id: CustomerNotification["id"]) =>
    request<unknown>(`/api/notifications/${encodeURIComponent(String(id))}/read`, json("PATCH")),
  requestPasswordReset: (email: string) =>
    request<Record<string, unknown>>("/api/auth/forgot-password", json("POST", { email })),
};

export function getApiBaseUrl() {
  return BASE_URL;
}
