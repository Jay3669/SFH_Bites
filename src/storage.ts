import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import type { MenuItem } from "./api";

const TOKEN_KEY = "sfh_customer_token";
const REFRESH_TOKEN_KEY = "sfh_customer_refresh_token";
const CART_KEY = "sfh_customer_cart";
const WISHLIST_KEY = "sfh_customer_wishlist";

export type StoredCart = Record<string, { item: MenuItem; quantity: number }>;

function cartStorageKey(userId?: string) {
  return userId ? `${CART_KEY}:${encodeURIComponent(userId)}` : CART_KEY;
}

function parseCart(raw: string): StoredCart {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw new Error("Saved cart data is unreadable. Clear the cart to continue.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Saved cart data is invalid. Clear the cart to continue.");
  }
  const cart: StoredCart = {};
  for (const [key, entry] of Object.entries(value)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("Saved cart data is invalid. Clear the cart to continue.");
    }
    const saved = entry as { item?: MenuItem; quantity?: number };
    if (
      !saved.item ||
      String(saved.item.id) !== key ||
      typeof saved.item.name !== "string" ||
      !Number.isFinite(Number(saved.item.price)) ||
      Number(saved.item.price) < 0 ||
      !Number.isInteger(saved.quantity) ||
      Number(saved.quantity) < 1 ||
      Number(saved.quantity) > 50
    ) {
      throw new Error("Saved cart data is invalid. Clear the cart to continue.");
    }
    cart[key] = { item: saved.item, quantity: Number(saved.quantity) };
  }
  return cart;
}

export async function readCart(userId?: string): Promise<StoredCart> {
  const raw = await AsyncStorage.getItem(cartStorageKey(userId));
  return raw ? parseCart(raw) : {};
}

export async function saveCart(cart: StoredCart, userId?: string): Promise<void> {
  await AsyncStorage.setItem(cartStorageKey(userId), JSON.stringify(cart));
}

export async function clearCart(userId?: string): Promise<void> {
  await AsyncStorage.removeItem(cartStorageKey(userId));
}

function wishlistStorageKey(userId?: string) {
  return userId ? `${WISHLIST_KEY}:${encodeURIComponent(userId)}` : WISHLIST_KEY;
}

export async function readWishlist(userId?: string): Promise<string[]> {
  const raw = await AsyncStorage.getItem(wishlistStorageKey(userId));
  if (!raw) return [];
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value)
      ? value.filter((id): id is string => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}

export async function saveWishlist(ids: string[], userId?: string): Promise<void> {
  await AsyncStorage.setItem(wishlistStorageKey(userId), JSON.stringify([...new Set(ids)]));
}

export async function clearWishlist(userId?: string): Promise<void> {
  await AsyncStorage.removeItem(wishlistStorageKey(userId));
}

export async function readToken(): Promise<string | null> {
  try {
    return Platform.OS === "web"
      ? await AsyncStorage.getItem(TOKEN_KEY)
      : await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function saveToken(token: string): Promise<void> {
  if (Platform.OS === "web") await AsyncStorage.setItem(TOKEN_KEY, token);
  else await SecureStore.setItemAsync(TOKEN_KEY, token);
}

export async function clearToken(): Promise<void> {
  if (Platform.OS === "web") await AsyncStorage.removeItem(TOKEN_KEY);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function readRefreshToken(): Promise<string | null> {
  try {
    return Platform.OS === "web"
      ? await AsyncStorage.getItem(REFRESH_TOKEN_KEY)
      : await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function saveRefreshToken(token: string): Promise<void> {
  if (Platform.OS === "web") await AsyncStorage.setItem(REFRESH_TOKEN_KEY, token);
  else await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token);
}

export async function clearRefreshToken(): Promise<void> {
  if (Platform.OS === "web") await AsyncStorage.removeItem(REFRESH_TOKEN_KEY);
  else await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}
