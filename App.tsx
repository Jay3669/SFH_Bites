import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as Location from "expo-location";
import {
  Address,
  api,
  ApiError,
  CustomerConfig,
  CustomerOrder,
  CustomerUser,
  MenuCategory,
  MenuItem,
  setApiToken,
} from "./src/api";
import { clearToken, readToken, saveToken } from "./src/storage";

type Screen = "home" | "cart" | "account" | "orders" | "order";
type Cart = Record<string, { item: MenuItem; quantity: number }>;
type PaymentMethod = "pay_at_restaurant" | "cash_on_delivery" | "upi";

const COLORS = {
  green: "#164d37",
  dark: "#183c2c",
  orange: "#e99137",
  cream: "#fffaf3",
  paper: "#ffffff",
  text: "#20352b",
  muted: "#718078",
  line: "#e9e8df",
  pale: "#f5f1e8",
  red: "#b44232",
};
const LOCAL_LOGO = require("./assets/sfh-logo.png");

const money = (value?: number | string) =>
  `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const orderId = (order: CustomerOrder) => String(order.id);
const orderTotal = (order: CustomerOrder) => Number(order.totalAmount || 0);
const orderStatus = (order: CustomerOrder) => order.orderStatus;
const orderDate = (order: CustomerOrder) => {
  const value = order.createdAt;
  return value ? new Date(value).toLocaleDateString() : "";
};
const titleCase = (value?: string) =>
  (value || "pending").replace(/[_-]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Something went wrong. Please try again.";
const nextIdempotencyKey = () => `sfh-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function defaultPaymentMethod(config: CustomerConfig | null, fulfillment: "pickup" | "delivery"): PaymentMethod {
  if (fulfillment === "delivery") {
    if (config?.paymentMethods.cashOnDelivery) return "cash_on_delivery";
    if (config?.paymentMethods.upi) return "upi";
    return "cash_on_delivery";
  }
  if (config?.paymentMethods.payAtRestaurant) return "pay_at_restaurant";
  if (config?.paymentMethods.upi) return "upi";
  return "pay_at_restaurant";
}

function Button({
  label,
  onPress,
  kind = "primary",
  disabled = false,
  compact = false,
}: {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "quiet" | "danger";
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.button,
        compact && styles.buttonCompact,
        kind === "primary" && styles.buttonPrimary,
        kind === "secondary" && styles.buttonSecondary,
        kind === "quiet" && styles.buttonQuiet,
        kind === "danger" && styles.buttonDanger,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.buttonText, kind !== "primary" && styles.buttonTextDark]}>{label}</Text>
    </Pressable>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  secureTextEntry,
  keyboardType,
  multiline,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  keyboardType?: "default" | "email-address" | "phone-pad" | "decimal-pad";
  multiline?: boolean;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder || label}
        placeholderTextColor="#a5aaa5"
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
        multiline={multiline}
        style={[styles.input, multiline && styles.inputMultiline]}
      />
    </View>
  );
}

function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={styles.sectionTitleWrap}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
    </View>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AppContent />
    </SafeAreaProvider>
  );
}

function AppContent() {
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const compact = width < 620;
  const medium = width >= 620 && width < 900;
  const [screen, setScreen] = useState<Screen>("home");
  const [config, setConfig] = useState<CustomerConfig | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [cart, setCart] = useState<Cart>({});
  const [tokenReady, setTokenReady] = useState(false);
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<CustomerOrder | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authForm, setAuthForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone_number: "",
    password: "",
  });
  const [profileForm, setProfileForm] = useState({ first_name: "", last_name: "", email: "", phone_number: "" });
  const [addressForm, setAddressForm] = useState({
    label: "",
    recipient_name: "",
    address_line_1: "",
    address_line_2: "",
    city: "",
    state: "",
    postal_code: "",
    phone_number: "",
    latitude: "",
    longitude: "",
  });
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [fulfillment, setFulfillment] = useState<"pickup" | "delivery">("pickup");
  const [payment, setPayment] = useState<PaymentMethod>("pay_at_restaurant");
  const [checkoutAddress, setCheckoutAddress] = useState<string>("");
  const [transactionReference, setTransactionReference] = useState("");
  const [proofName, setProofName] = useState("");
  const [proofBase64, setProofBase64] = useState("");
  const [proofType, setProofType] = useState<"image/jpeg" | "image/png" | "image/webp">("image/jpeg");
  const checkoutAttempt = useRef<{ signature: string; key: string } | null>(null);

  const reloadMenu = useCallback(async () => {
    const [configResult, menuResult] = await Promise.allSettled([api.config(), api.menu()]);
    if (configResult.status === "fulfilled") {
      setConfig(configResult.value);
      const deliveryOnly = configResult.value.deliveryEnabled && !configResult.value.pickupEnabled;
      const nextFulfillment = deliveryOnly ? "delivery" : "pickup";
      setFulfillment(nextFulfillment);
      setPayment(defaultPaymentMethod(configResult.value, nextFulfillment));
    } else setError(errorText(configResult.reason));
    if (menuResult.status === "fulfilled") setCategories(menuResult.value.categories || []);
    else setError(errorText(menuResult.reason));
  }, []);

  const loadAddresses = useCallback(async () => {
    const result = await api.addresses();
    const list = result.addresses || [];
    setAddresses(list);
    setCheckoutAddress((current) => {
      if (current && list.some((address) => String(address.id) === current)) return current;
      return list.length ? String(list[0].id) : "";
    });
  }, []);

  const loadOrders = useCallback(async () => {
    const result = await api.orders();
    setOrders(result.orders || []);
  }, []);

  const loadProfile = useCallback(async () => {
    const profileResult = await api.profile();
    const profile = (profileResult as CustomerUser & { user?: CustomerUser }).user || profileResult;
    setUser(profile);
    setProfileForm({
      first_name: String(profile.first_name || ""),
      last_name: String(profile.last_name || ""),
      email: String(profile.email || ""),
      phone_number: String(profile.phone_number || ""),
    });
    await loadAddresses();
  }, [loadAddresses]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      await reloadMenu();
      const savedToken = await readToken();
      if (savedToken) {
        setApiToken(savedToken);
        try {
          await loadProfile();
        } catch (loadError) {
          setError(errorText(loadError));
        }
      }
      if (active) {
        setTokenReady(true);
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadProfile, reloadMenu]);

  const cartItems = Object.values(cart);
  const itemCount = cartItems.reduce((sum, entry) => sum + entry.quantity, 0);
  const subtotal = cartItems.reduce((sum, entry) => sum + Number(entry.item.price) * entry.quantity, 0);
  const discount = subtotal * ((config?.fees?.discountPercent || 0) / 100);
  const tax = (subtotal - discount) * ((config?.fees?.taxRate || 0) / 100);
  const deliveryFee = fulfillment === "delivery" ? Number(config?.fees?.deliveryCharge || 0) : 0;
  const total = subtotal - discount + tax + deliveryFee;

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return categories.flatMap((category) =>
      category.items
        .filter((item) => item.available)
        .filter((item) => categoryFilter === "all" || String(category.id) === categoryFilter)
        .filter((item) => !query || `${item.name} ${item.description || ""}`.toLowerCase().includes(query))
        .map((item) => ({ item, category })),
    );
  }, [categories, categoryFilter, search]);

  const run = async (action: () => Promise<void>) => {
    setError("");
    setNotice("");
    setBusy(true);
    try {
      await action();
    } catch (actionError) {
      setError(errorText(actionError));
    } finally {
      setBusy(false);
    }
  };

  const addToCart = (item: MenuItem) => {
    if ((cart[String(item.id)]?.quantity || 0) >= 50) {
      setError("The API allows up to 50 of each menu item per order.");
      return;
    }
    setCart((current) => {
      const key = String(item.id);
      return {
        ...current,
        [key]: { item, quantity: (current[key]?.quantity || 0) + 1 },
      };
    });
    setNotice(`${item.name} added to your bag.`);
    setError("");
  };

  const changeQuantity = (itemId: MenuItem["id"], delta: number) => {
    if (delta > 0 && (cart[String(itemId)]?.quantity || 0) >= 50) {
      setError("The API allows up to 50 of each menu item per order.");
      return;
    }
    setCart((current) => {
      const next = { ...current };
      const key = String(itemId);
      const quantity = (next[key]?.quantity || 0) + delta;
      if (quantity <= 0) delete next[key];
      else next[key] = { ...next[key], quantity };
      return next;
    });
  };

  const requireUser = () => {
    if (!user) {
      setError("Please sign in to continue.");
      setScreen("account");
      return false;
    }
    return true;
  };

  const submitAuth = () =>
    run(async () => {
      const email = authForm.email.trim();
      const phoneNumber = authForm.phone_number.trim();
      if (!authForm.password) throw new Error("Enter your password.");
      if (authMode === "register" && (authForm.password.length < 8 || authForm.password.length > 128)) {
        throw new Error("Choose a password between 8 and 128 characters.");
      }
      if (authMode === "login" && !email) throw new Error("Enter your email or phone number and password.");
      if (authMode === "register" && !authForm.first_name.trim()) {
        throw new Error("Add your first name to create an account.");
      }
      if (authMode === "register" && !email && !phoneNumber) {
        throw new Error("Add an email address or phone number to create an account.");
      }
      if (
        email &&
        (authMode === "register" || email.includes("@")) &&
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
      ) {
        throw new Error("Enter a valid email address.");
      }
      if (authMode === "login" && !email.includes("@") && (email.length < 7 || email.length > 24)) {
        throw new Error("Enter a valid email address or phone number.");
      }
      if (phoneNumber && (phoneNumber.length < 7 || phoneNumber.length > 24)) {
        throw new Error("Enter a phone number between 7 and 24 characters.");
      }
      const result =
        authMode === "register"
          ? await api.register({
              first_name: authForm.first_name.trim(),
              last_name: authForm.last_name.trim() || null,
              ...(email ? { email } : {}),
              ...(phoneNumber ? { phone_number: phoneNumber } : {}),
              password: authForm.password,
            })
          : await api.login({ identifier: email, password: authForm.password });
      await saveToken(result.token);
      setApiToken(result.token);
      setUser(result.user);
      setProfileForm({
        first_name: String(result.user.first_name || ""),
        last_name: String(result.user.last_name || ""),
        email: String(result.user.email || (authMode === "register" || email.includes("@") ? email : "")),
        phone_number: String(result.user.phone_number || phoneNumber || (authMode === "login" && !email.includes("@") ? email : "")),
      });
      await loadAddresses();
      setNotice(authMode === "register" ? "Your account is ready." : "Welcome back.");
    });

  const signOut = () =>
    run(async () => {
      await clearToken();
      setApiToken(null);
      setUser(null);
      setAddresses([]);
      setOrders([]);
      setNotice("You have signed out.");
    });

  const saveProfile = () =>
    run(async () => {
      const email = profileForm.email.trim();
      const phoneNumber = profileForm.phone_number.trim();
      if (!profileForm.first_name.trim()) throw new Error("First name is required.");
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
      if (phoneNumber && (phoneNumber.length < 7 || phoneNumber.length > 24)) {
        throw new Error("Enter a phone number between 7 and 24 characters.");
      }
      const response = await api.updateProfile({
        first_name: profileForm.first_name.trim(),
        last_name: profileForm.last_name.trim() || null,
        email: email || null,
        phone_number: phoneNumber || null,
      });
      const updated =
        (response as CustomerUser & { user?: CustomerUser; profile?: CustomerUser }).user ||
        (response as CustomerUser & { profile?: CustomerUser }).profile ||
        response;
      setUser(updated);
      setNotice("Profile updated.");
    });

  const clearAddressForm = () => {
    setAddressForm({
      label: "",
      recipient_name: [user?.first_name, user?.last_name].filter(Boolean).join(" "),
      address_line_1: "",
      address_line_2: "",
      city: "",
      state: "",
      postal_code: "",
      phone_number: String(user?.phone_number || ""),
      latitude: "",
      longitude: "",
    });
    setEditingAddress(null);
  };

  const saveAddress = () =>
    run(async () => {
      const latitude = Number(addressForm.latitude);
      const longitude = Number(addressForm.longitude);
      if (
        !addressForm.label.trim() ||
        !addressForm.recipient_name.trim() ||
        !addressForm.phone_number.trim() ||
        !addressForm.address_line_1.trim() ||
        !addressForm.city.trim() ||
        !addressForm.state.trim() ||
        !addressForm.postal_code.trim()
      ) {
        throw new Error("Complete the address label, recipient, phone, street, city, state and postal code.");
      }
      if (addressForm.phone_number.trim().length < 7 || addressForm.phone_number.trim().length > 24) {
        throw new Error("Enter a phone number between 7 and 24 characters.");
      }
      if (
        !Number.isFinite(latitude) ||
        !Number.isFinite(longitude) ||
        latitude < -90 ||
        latitude > 90 ||
        longitude < -180 ||
        longitude > 180
      ) {
        throw new Error("Enter valid latitude and longitude coordinates for delivery routing.");
      }
      const body: Omit<Address, "id"> = {
        label: addressForm.label.trim(),
        recipient_name: addressForm.recipient_name.trim(),
        phone_number: addressForm.phone_number.trim(),
        address_line_1: addressForm.address_line_1.trim(),
        address_line_2: addressForm.address_line_2.trim() || null,
        city: addressForm.city.trim(),
        state: addressForm.state.trim(),
        postal_code: addressForm.postal_code.trim(),
        latitude,
        longitude,
        is_default: editingAddress?.is_default || false,
      };
      if (editingAddress) await api.updateAddress(editingAddress.id, body);
      else await api.createAddress(body);
      await loadAddresses();
      setShowAddressForm(false);
      clearAddressForm();
      setNotice(editingAddress ? "Address updated." : "Address saved.");
    });

  const beginEditAddress = (address: Address) => {
    setEditingAddress(address);
    setAddressForm({
      label: String(address.label || ""),
      recipient_name: String(address.recipient_name || ""),
      address_line_1: String(address.address_line_1 || ""),
      address_line_2: String(address.address_line_2 || ""),
      city: String(address.city || ""),
      state: String(address.state || ""),
      postal_code: String(address.postal_code || ""),
      phone_number: String(address.phone_number || ""),
      latitude: String(address.latitude ?? ""),
      longitude: String(address.longitude ?? ""),
    });
    setShowAddressForm(true);
  };

  const deleteAddress = (address: Address) =>
    run(async () => {
      await api.deleteAddress(address.id);
      await loadAddresses();
      setNotice("Address removed.");
    });

  const captureAddressLocation = () =>
    run(async () => {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        throw new Error("Allow location access or enter the address coordinates manually.");
      }
      const location = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setAddressForm((current) => ({
        ...current,
        latitude: String(location.coords.latitude),
        longitude: String(location.coords.longitude),
      }));
      setNotice("Current coordinates added. Check the address details before saving.");
    });

  const placeOrder = () =>
    run(async () => {
      if (!config?.orderingEnabled) throw new Error("Online ordering is currently unavailable.");
      if (!cartItems.length) throw new Error("Your bag is empty.");
      if (cartItems.length > 50) throw new Error("An order can contain up to 50 different menu items.");
      if (subtotal < Number(config.fees.minimumOrder || 0)) {
        throw new Error(`The minimum order is ${money(config.fees.minimumOrder)}.`);
      }
      if (fulfillment === "delivery" && !config.deliveryEnabled) throw new Error("Delivery is currently unavailable.");
      if (fulfillment === "pickup" && !config.pickupEnabled) throw new Error("Pickup is currently unavailable.");
      if (fulfillment === "delivery" && !checkoutAddress) throw new Error("Choose a saved delivery address.");
      const methodEnabled =
        (payment === "pay_at_restaurant" && fulfillment === "pickup" && config.paymentMethods.payAtRestaurant) ||
        (payment === "cash_on_delivery" && fulfillment === "delivery" && config.paymentMethods.cashOnDelivery) ||
        (payment === "upi" && config.paymentMethods.upi);
      if (!methodEnabled) {
        throw new Error("Choose an available payment method.");
      }
      const items = cartItems.map(({ item, quantity }) => ({ menuItemId: item.id, quantity }));
      const addressId = fulfillment === "delivery" ? checkoutAddress : undefined;
      const signature = JSON.stringify({
        customerId: user?.id,
        fulfillmentType: fulfillment,
        paymentMethod: payment,
        addressId: addressId ?? null,
        items,
      });
      if (!checkoutAttempt.current || checkoutAttempt.current.signature !== signature) {
        checkoutAttempt.current = { signature, key: nextIdempotencyKey() };
      }
      const result = await api.createOrder({
        fulfillmentType: fulfillment,
        paymentMethod: payment,
        ...(addressId ? { addressId } : {}),
        items,
        idempotencyKey: checkoutAttempt.current.key,
      });
      setSelectedOrder(result.order);
      setCart({});
      checkoutAttempt.current = null;
      setScreen("order");
      setNotice(
        payment === "upi"
          ? "Order placed. Payment is pending until the team confirms your UPI payment."
          : "Your order has been placed.",
      );
    });

  const openCheckout = () => {
    if (!requireUser()) return;
    if (!config?.orderingEnabled) {
      setError("Online ordering is currently unavailable.");
      return;
    }
    setError("");
    setScreen("cart");
  };

  const refreshOrder = async (id: CustomerOrder["id"]) => {
    const result = await api.order(id);
    setSelectedOrder(result.order);
    setOrders((current) => current.map((item) => (orderId(item) === String(id) ? result.order : item)));
  };

  const cancelOrder = (order: CustomerOrder) =>
    run(async () => {
      await api.cancelOrder(order.id);
      await refreshOrder(order.id);
      await loadOrders();
      setNotice("Cancellation update received.");
    });

  const selectProof = async () => {
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"] });
      if (result.canceled || !result.assets[0]) return;
      const asset = result.assets[0];
      const compressed = await manipulateAsync(
        asset.uri,
        [{ resize: { width: 1600, height: 1600 } }],
        { compress: 0.75, format: SaveFormat.JPEG, base64: true },
      );
      if (!compressed.base64) throw new Error("The selected image could not be prepared.");
      const padding = compressed.base64.endsWith("==") ? 2 : compressed.base64.endsWith("=") ? 1 : 0;
      const byteLength = (compressed.base64.length * 3) / 4 - padding;
      if (compressed.base64.length > 7_000_000 || byteLength > 5 * 1024 * 1024) {
        throw new Error("Choose a smaller payment screenshot (maximum 5 MB after compression).");
      }
      setProofName(asset.fileName || "payment-proof.jpg");
      setProofBase64(compressed.base64);
      setProofType("image/jpeg");
    } catch (pickerError) {
      setError(errorText(pickerError));
    }
  };

  const uploadProof = () => {
    if (!selectedOrder || !proofBase64) {
      setError("Choose a payment screenshot before submitting.");
      return;
    }
    run(async () => {
      if (transactionReference.trim().length > 120) {
        throw new Error("Transaction references can be at most 120 characters.");
      }
      await api.uploadPaymentProof(selectedOrder.id, {
        ...(transactionReference.trim() ? { transactionReference: transactionReference.trim() } : {}),
        contentType: proofType,
        imageBase64: proofBase64,
      });
      await refreshOrder(selectedOrder.id);
      setProofBase64("");
      setProofName("");
      setNotice("Payment proof submitted. UPI payment is not confirmed until reviewed by the Surya Food Hub team.");
    });
  };

  const fetchOrders = () =>
    run(async () => {
      await loadOrders();
      setScreen("orders");
    });

  const canCancel = (order: CustomerOrder) =>
    String(orderStatus(order) || "").toUpperCase() === "PENDING" &&
    ["PENDING", "FAILED"].includes(String(order.paymentStatus || "").toUpperCase());

  const renderErrors = () =>
    error || notice ? (
      <View style={[styles.alert, error ? styles.alertError : styles.alertSuccess]}>
        <Text style={[styles.alertText, error ? styles.alertErrorText : styles.alertSuccessText]}>
          {error || notice}
        </Text>
        {error ? (
          <Pressable accessibilityRole="button" onPress={() => setError("")} style={styles.alertClose}>
            <Text style={styles.alertErrorText}>×</Text>
          </Pressable>
        ) : null}
      </View>
    ) : null;

  const renderHeader = () => (
    <View style={styles.header}>
      <View style={[styles.headerInner, compact && styles.headerCompact]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setScreen("home");
            setError("");
          }}
          style={styles.brand}
        >
          <Image source={LOCAL_LOGO} style={styles.logo} resizeMode="contain" />
          <View>
            <Text style={styles.brandName}>{config?.brandName || "Surya Food Hub"}</Text>
            {!compact ? <Text style={styles.brandTag}>Fresh, hearty, made with love</Text> : null}
          </View>
        </Pressable>
        {compact ? (
          <Pressable accessibilityRole="button" onPress={() => setScreen("cart")} style={styles.bagButton}>
            <Text style={styles.bagText}>Bag{itemCount ? ` · ${itemCount}` : ""}</Text>
          </Pressable>
        ) : <View style={styles.navigation}>
          {[
            ["home", "Menu"],
            ["orders", "My orders"],
            ["account", user ? "My account" : "Sign in"],
          ].map(([id, label]) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              onPress={() => (id === "orders" ? (user ? void fetchOrders() : (setScreen("account"), setError("Please sign in to view your orders."))) : setScreen(id as Screen))}
              style={[styles.navLink, screen === id && styles.navLinkActive]}
            >
              <Text style={[styles.navText, screen === id && styles.navTextActive]}>{label}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => setScreen("cart")} style={styles.bagButton}>
            <Text style={styles.bagText}>Bag{itemCount ? ` · ${itemCount}` : ""}</Text>
          </Pressable>
        </View>}
      </View>
      {compact ? (
        <View style={styles.mobileNavigation}>
          {[
            ["home", "Menu"],
            ["orders", "Orders"],
            ["account", user ? "Account" : "Sign in"],
          ].map(([id, label]) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              onPress={() => (id === "orders" ? (user ? void fetchOrders() : (setScreen("account"), setError("Please sign in to view your orders."))) : setScreen(id as Screen))}
              style={[styles.mobileNavLink, screen === id && styles.navLinkActive]}
            >
              <Text style={[styles.navText, screen === id && styles.navTextActive]}>{label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  const renderFooter = () => (
    <View style={styles.footer}>
      <Text style={styles.footerBrand}>Surya Food Hub</Text>
      <Text style={styles.footerText}>Good food brings us together.</Text>
    </View>
  );

  const renderMenu = () => (
    <>
      <View style={[styles.hero, compact && styles.heroCompact, medium && styles.heroMedium]}>
        <View style={[styles.heroCopy, compact && styles.heroCopyCompact]}>
          <Text style={styles.eyebrow}>A LITTLE JOY, SERVED FRESH</Text>
          <Text style={[styles.heroTitle, compact && styles.heroTitleCompact]}>Comfort food,{ "\n" }made for sharing.</Text>
          <Text style={styles.heroSubtitle}>Find your favourites and bring something delicious to the table.</Text>
          <Button label="Explore the menu  ↓" onPress={() => setCategoryFilter("all")} compact />
        </View>
        {!compact ? <View style={[styles.heroArt, medium && styles.heroArtMedium]}>
          <Image source={LOCAL_LOGO} style={styles.heroLogo} resizeMode="contain" />
          <Text style={styles.heroArtCaption}>Made fresh. Loved always.</Text>
        </View> : null}
      </View>
      <View style={styles.menuArea}>
        <View style={styles.menuHeadingRow}>
          <SectionTitle title="Our menu" subtitle="A few favourites, prepared fresh for you." />
          {config?.orderingEnabled === false ? (
            <Text style={styles.closedBadge}>Ordering unavailable</Text>
          ) : null}
        </View>
        <View style={styles.searchBox}>
          <Text style={styles.searchIcon}>⌕</Text>
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search dishes..."
            placeholderTextColor="#89938c"
            style={styles.searchInput}
            accessibilityLabel="Search menu"
          />
          {search ? <Pressable onPress={() => setSearch("")}><Text style={styles.clearSearch}>Clear</Text></Pressable> : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryRow}>
          <Pressable
            onPress={() => setCategoryFilter("all")}
            style={[styles.categoryPill, categoryFilter === "all" && styles.categoryPillSelected]}
          >
            <Text style={[styles.categoryText, categoryFilter === "all" && styles.categoryTextSelected]}>Everything</Text>
          </Pressable>
          {categories.map((category) => (
            <Pressable
              key={String(category.id)}
              onPress={() => setCategoryFilter(String(category.id))}
              style={[styles.categoryPill, categoryFilter === String(category.id) && styles.categoryPillSelected]}
            >
              <Text style={[styles.categoryText, categoryFilter === String(category.id) && styles.categoryTextSelected]}>
                {category.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        {loading ? (
          <View style={styles.stateBox}><ActivityIndicator color={COLORS.green} /><Text style={styles.stateText}>Preparing something delicious…</Text></View>
        ) : filteredItems.length ? (
          <View style={[styles.productGrid, wide && styles.productGridWide]}>
            {filteredItems.map(({ item, category }) => (
              <View key={String(item.id)} style={[styles.productCard, wide && styles.productCardWide, medium && styles.productCardMedium]}>
                <View style={styles.productImageWrap}>
                  {item.imageUrl ? (
                    <Image source={{ uri: item.imageUrl }} style={styles.productImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.foodPlaceholder}><Text style={styles.foodEmoji}>✦</Text><Text style={styles.foodPlaceholderText}>Freshly made</Text></View>
                  )}
                  {item.foodType ? (
                    <View style={styles.foodTag}>
                      <View style={[styles.foodDot, String(item.foodType).toLowerCase().includes("non") && styles.nonVegDot]} />
                      <Text style={styles.foodTagText}>
                        {String(item.foodType).toLowerCase() === "egg"
                          ? "Egg"
                          : String(item.foodType).toLowerCase().includes("non")
                            ? "Non-veg"
                            : "Veg"}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.productInfo}>
                  <Text style={styles.productCategory}>{category.name}</Text>
                  <Text style={styles.productName}>{item.name}</Text>
                  {item.description ? <Text numberOfLines={2} style={styles.productDescription}>{item.description}</Text> : <Text numberOfLines={2} style={styles.productDescription}>Made fresh and served with care.</Text>}
                  <View style={styles.productBottom}>
                    <Text style={styles.productPrice}>{money(item.price)}</Text>
                    <Button
                      label={cart[String(item.id)] ? `Add more · ${cart[String(item.id)].quantity}` : "Add"}
                      onPress={() => addToCart(item)}
                      compact
                      disabled={config?.orderingEnabled === false}
                    />
                  </View>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>⌕</Text>
            <Text style={styles.emptyTitle}>Nothing on the plate just yet</Text>
            <Text style={styles.stateText}>Try another search or category.</Text>
          </View>
        )}
      </View>
    </>
  );

  const renderCart = () => (
    <View style={styles.contentPanel}>
      <SectionTitle title="Your bag" subtitle="A lovely meal is just a few steps away." />
      {!cartItems.length ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>♡</Text>
          <Text style={styles.emptyTitle}>Your bag is waiting</Text>
          <Text style={styles.stateText}>Add something delicious from the menu to get started.</Text>
          <Button label="Browse the menu" onPress={() => setScreen("home")} />
        </View>
      ) : (
        <View style={[styles.checkoutColumns, wide && styles.checkoutColumnsWide]}>
          <View style={styles.checkoutMain}>
            <View style={styles.card}>
              {cartItems.map(({ item, quantity }, index) => (
                <View key={String(item.id)} style={[styles.cartLine, index > 0 && styles.borderTop]}>
                  <View style={styles.cartThumb}><Text style={styles.cartThumbIcon}>✦</Text></View>
                  <View style={styles.cartItemCopy}>
                    <Text style={styles.productName}>{item.name}</Text>
                    <Text style={styles.productDescription}>{money(item.price)} each</Text>
                  </View>
                  <View style={styles.quantityStepper}>
                    <Pressable accessibilityLabel="Remove one" onPress={() => changeQuantity(item.id, -1)} style={styles.quantityButton}><Text style={styles.quantityText}>−</Text></Pressable>
                    <Text style={styles.quantityNumber}>{quantity}</Text>
                    <Pressable accessibilityLabel="Add one" onPress={() => changeQuantity(item.id, 1)} style={styles.quantityButton}><Text style={styles.quantityText}>+</Text></Pressable>
                  </View>
                  <Text style={styles.lineTotal}>{money(Number(item.price) * quantity)}</Text>
                </View>
              ))}
            </View>
            <View style={styles.card}>
              <Text style={styles.cardTitle}>How would you like it?</Text>
              <View style={styles.choiceRow}>
                {config?.pickupEnabled ? (
                  <Choice label="Pick up" detail="Collect your order" selected={fulfillment === "pickup"} onPress={() => { setFulfillment("pickup"); setPayment(defaultPaymentMethod(config, "pickup")); }} />
                ) : null}
                {config?.deliveryEnabled ? (
                  <Choice label="Delivery" detail="Bring it to your door" selected={fulfillment === "delivery"} onPress={() => { setFulfillment("delivery"); setPayment(defaultPaymentMethod(config, "delivery")); }} />
                ) : null}
              </View>
              {fulfillment === "delivery" ? (
                <View style={styles.addressChoices}>
                  <View style={styles.subheadingRow}>
                    <Text style={styles.fieldLabel}>Delivery address</Text>
                    {user ? <Pressable onPress={() => { setScreen("account"); setShowAddressForm(true); }}><Text style={styles.inlineLink}>Manage addresses</Text></Pressable> : null}
                  </View>
                  {addresses.length ? addresses.map((address) => (
                    <Pressable key={String(address.id)} onPress={() => setCheckoutAddress(String(address.id))} style={[styles.addressChoice, checkoutAddress === String(address.id) && styles.addressChoiceSelected]}>
                      <View style={[styles.radio, checkoutAddress === String(address.id) && styles.radioSelected]} />
                      <View style={styles.addressCopy}>
                      <Text style={styles.addressName}>{address.label}</Text>
                      <Text style={styles.addressText}>{[address.address_line_1, address.address_line_2, address.city, address.state, address.postal_code].filter(Boolean).join(", ")}</Text>
                      </View>
                    </Pressable>
                  )) : <Text style={styles.stateText}>Save an address in your account before choosing delivery.</Text>}
                </View>
              ) : null}
              <Text style={[styles.cardTitle, styles.paymentTitle]}>Payment method</Text>
              <View style={styles.paymentOptions}>
                {fulfillment === "pickup" && config?.paymentMethods.payAtRestaurant ? <Choice label="At the restaurant" detail="Pay when you collect" selected={payment === "pay_at_restaurant"} onPress={() => setPayment("pay_at_restaurant")} /> : null}
                {fulfillment === "delivery" && config?.paymentMethods.cashOnDelivery ? <Choice label="Cash on delivery" detail="Pay when your order arrives" selected={payment === "cash_on_delivery"} onPress={() => setPayment("cash_on_delivery")} /> : null}
                {config?.paymentMethods.upi ? <Choice label="UPI" detail="Pay and share your transaction proof" selected={payment === "upi"} onPress={() => setPayment("upi")} /> : null}
                {!config?.paymentMethods.upi &&
                !(fulfillment === "pickup" ? config?.paymentMethods.payAtRestaurant : config?.paymentMethods.cashOnDelivery) ? (
                  <Text style={styles.stateText}>No payment method is currently enabled for this order type.</Text>
                ) : null}
              </View>
              {payment === "upi" ? (
                <View style={styles.upiNote}>
                  {config?.upi?.qrImageUrl ? <Image source={{ uri: config.upi.qrImageUrl }} style={styles.upiQr} resizeMode="contain" /> : null}
                  <View style={styles.upiCopy}>
                    <Text style={styles.upiTitle}>UPI payment details</Text>
                    {config?.upi?.id ? <Text style={styles.upiId}>Pay to {config.upi.id}</Text> : null}
                    {config?.upi?.instructions ? <Text style={styles.upiInstructions}>{config.upi.instructions}</Text> : null}
                    <Text style={styles.upiInstructions}>Your order will remain payment pending until the team reviews your proof.</Text>
                  </View>
                </View>
              ) : null}
            </View>
          </View>
          <View style={[styles.summaryCard, wide && styles.summaryCardWide]}>
            <Text style={styles.cardTitle}>Order summary</Text>
            <SummaryLine label="Subtotal" value={money(subtotal)} />
            {discount > 0 ? <SummaryLine label={`Discount (${config?.fees.discountPercent}%)`} value={`−${money(discount)}`} /> : null}
            <SummaryLine label={`Tax${config?.fees.taxRate ? ` (${config.fees.taxRate}%)` : ""}`} value={money(tax)} />
            {fulfillment === "delivery" ? <SummaryLine label="Delivery" value={money(deliveryFee)} /> : null}
            <View style={[styles.summaryRow, styles.summaryTotal]}><Text style={styles.totalLabel}>Total</Text><Text style={styles.totalValue}>{money(total)}</Text></View>
            {Number(config?.fees.minimumOrder || 0) > subtotal ? <Text style={styles.minimumHint}>Minimum order: {money(config?.fees.minimumOrder)}</Text> : null}
            <Button label={busy ? "Placing order…" : "Place order"} onPress={placeOrder} disabled={busy || !config?.orderingEnabled} />
            <Text style={styles.secureNote}>Your order is submitted securely to Surya Food Hub.</Text>
          </View>
        </View>
      )}
    </View>
  );

  const renderAccount = () => (
    <View style={styles.contentPanel}>
      <SectionTitle title={user ? "Your account" : "A seat at our table"} subtitle={user ? "Manage your details and delivery addresses." : "Sign in or create an account to place your order."} />
      {!user ? (
        <View style={[styles.authCard, wide && styles.authCardWide]}>
          <View style={styles.authTabs}>
            <Pressable onPress={() => { setAuthMode("login"); setError(""); }} style={[styles.authTab, authMode === "login" && styles.authTabActive]}><Text style={[styles.authTabText, authMode === "login" && styles.authTabTextActive]}>Sign in</Text></Pressable>
            <Pressable onPress={() => { setAuthMode("register"); setError(""); }} style={[styles.authTab, authMode === "register" && styles.authTabActive]}><Text style={[styles.authTabText, authMode === "register" && styles.authTabTextActive]}>Create account</Text></Pressable>
          </View>
          {authMode === "register" ? (
            <View style={styles.twoFields}>
              <Field label="First name" value={authForm.first_name} onChangeText={(v) => setAuthForm({ ...authForm, first_name: v })} />
              <Field label="Last name" value={authForm.last_name} onChangeText={(v) => setAuthForm({ ...authForm, last_name: v })} />
            </View>
          ) : null}
          <Field
            label={authMode === "login" ? "Email or phone number" : "Email (optional)"}
            value={authForm.email}
            keyboardType={authMode === "login" ? "default" : "email-address"}
            onChangeText={(v) => setAuthForm({ ...authForm, email: v })}
          />
          {authMode === "register" ? <Field label="Phone number" value={authForm.phone_number} keyboardType="phone-pad" onChangeText={(v) => setAuthForm({ ...authForm, phone_number: v })} /> : null}
          <Field label="Password" value={authForm.password} secureTextEntry onChangeText={(v) => setAuthForm({ ...authForm, password: v })} />
          <Button label={busy ? "Please wait…" : authMode === "login" ? "Sign in" : "Create my account"} onPress={submitAuth} disabled={busy} />
          <Text style={styles.secureNote}>Your account helps us keep your orders and addresses together.</Text>
        </View>
      ) : (
        <View style={styles.accountLayout}>
          <View style={styles.card}>
            <View style={styles.subheadingRow}>
              <Text style={styles.cardTitle}>Personal details</Text>
              <Button label="Sign out" kind="quiet" compact onPress={signOut} />
            </View>
            <View style={styles.twoFields}>
              <Field label="First name" value={profileForm.first_name} onChangeText={(v) => setProfileForm({ ...profileForm, first_name: v })} />
              <Field label="Last name" value={profileForm.last_name} onChangeText={(v) => setProfileForm({ ...profileForm, last_name: v })} />
            </View>
            <Field label="Email" value={profileForm.email} keyboardType="email-address" onChangeText={(v) => setProfileForm({ ...profileForm, email: v })} />
            <Field label="Phone number" value={profileForm.phone_number} keyboardType="phone-pad" onChangeText={(v) => setProfileForm({ ...profileForm, phone_number: v })} />
            <Button label={busy ? "Saving…" : "Save changes"} onPress={saveProfile} disabled={busy} />
          </View>
          <View style={styles.card}>
            <View style={styles.subheadingRow}>
              <Text style={styles.cardTitle}>Saved addresses</Text>
              <Button label="＋ Add address" kind="secondary" compact onPress={() => { clearAddressForm(); setShowAddressForm((current) => !current); }} />
            </View>
            {showAddressForm ? (
              <View style={styles.addressForm}>
                <Field label="Label (Home, Work…)" value={addressForm.label} onChangeText={(v) => setAddressForm({ ...addressForm, label: v })} />
                <Field label="Recipient name" value={addressForm.recipient_name} onChangeText={(v) => setAddressForm({ ...addressForm, recipient_name: v })} />
                <Field label="Contact phone" value={addressForm.phone_number} keyboardType="phone-pad" onChangeText={(v) => setAddressForm({ ...addressForm, phone_number: v })} />
                <Field label="Street address" value={addressForm.address_line_1} onChangeText={(v) => setAddressForm({ ...addressForm, address_line_1: v })} />
                <Field label="Apartment, floor (optional)" value={addressForm.address_line_2} onChangeText={(v) => setAddressForm({ ...addressForm, address_line_2: v })} />
                <View style={styles.twoFields}>
                  <Field label="City" value={addressForm.city} onChangeText={(v) => setAddressForm({ ...addressForm, city: v })} />
                  <Field label="State" value={addressForm.state} onChangeText={(v) => setAddressForm({ ...addressForm, state: v })} />
                </View>
                <View style={styles.twoFields}>
                  <Field label="Postal code" value={addressForm.postal_code} keyboardType="phone-pad" onChangeText={(v) => setAddressForm({ ...addressForm, postal_code: v })} />
                </View>
                <Text style={styles.addressCoordinateHint}>Delivery coverage needs the address coordinates.</Text>
                <Button
                  label={busy ? "Getting location…" : "Use current location"}
                  kind="secondary"
                  onPress={captureAddressLocation}
                  disabled={busy}
                  compact
                />
                <View style={styles.twoFields}>
                  <Field label="Latitude" value={addressForm.latitude} keyboardType="decimal-pad" onChangeText={(v) => setAddressForm({ ...addressForm, latitude: v })} />
                  <Field label="Longitude" value={addressForm.longitude} keyboardType="decimal-pad" onChangeText={(v) => setAddressForm({ ...addressForm, longitude: v })} />
                </View>
                <View style={styles.inlineActions}>
                  <Button label={busy ? "Saving…" : editingAddress ? "Update address" : "Save address"} onPress={saveAddress} disabled={busy} compact />
                  <Button label="Cancel" kind="quiet" onPress={() => { setShowAddressForm(false); clearAddressForm(); }} compact />
                </View>
              </View>
            ) : null}
            {addresses.length ? addresses.map((address) => (
              <View key={String(address.id)} style={styles.savedAddress}>
                <View style={styles.addressIcon}><Text style={styles.addressIconText}>⌂</Text></View>
                <View style={styles.addressCopy}>
                  <Text style={styles.addressName}>{address.label}{address.is_default ? " · Default" : ""}</Text>
                  <Text style={styles.addressText}>{address.recipient_name} · {address.phone_number}</Text>
                  <Text style={styles.addressText}>{[address.address_line_1, address.address_line_2, address.city, address.state, address.postal_code].filter(Boolean).join(", ")}</Text>
                  {address.phone_number ? <Text style={styles.addressText}>{String(address.phone_number)}</Text> : null}
                </View>
                <View style={styles.addressActions}>
                  <Pressable onPress={() => beginEditAddress(address)}><Text style={styles.inlineLink}>Edit</Text></Pressable>
                  <Pressable onPress={() => deleteAddress(address)}><Text style={styles.deleteLink}>Remove</Text></Pressable>
                </View>
              </View>
            )) : !showAddressForm ? <Text style={styles.stateText}>No saved addresses yet. Add one for faster checkout.</Text> : null}
          </View>
        </View>
      )}
    </View>
  );

  const renderOrders = () => (
    <View style={styles.contentPanel}>
      <SectionTitle title="Your orders" subtitle="Every good meal has a story. Here's yours." />
      {!user ? (
        <View style={styles.emptyCard}><Text style={styles.emptyTitle}>Sign in to see your orders</Text><Button label="Sign in" onPress={() => setScreen("account")} /></View>
      ) : busy && !orders.length ? (
        <View style={styles.stateBox}><ActivityIndicator color={COLORS.green} /><Text style={styles.stateText}>Loading your orders…</Text></View>
      ) : orders.length ? (
        <View style={styles.orderList}>
          {orders.map((order) => (
            <Pressable key={orderId(order)} onPress={() => {
              setSelectedOrder(order);
              setScreen("order");
              void run(async () => { await refreshOrder(order.id); });
            }} style={styles.orderCard}>
              <View style={styles.orderCardIcon}><Text style={styles.orderIconText}>✦</Text></View>
              <View style={styles.orderCardBody}>
                <View style={styles.subheadingRow}>
                  <Text style={styles.orderName}>Order #{order.orderNumber || orderId(order)}</Text>
                  <Text style={styles.orderPrice}>{money(orderTotal(order))}</Text>
                </View>
                <Text style={styles.orderMeta}>{orderDate(order)}{order.fulfillmentType ? `  ·  ${titleCase(order.fulfillmentType)}` : ""}</Text>
                <View style={styles.statusLine}>
                  <StatusPill label={titleCase(orderStatus(order))} />
                  {order.paymentStatus ? <Text style={styles.paymentStatus}>Payment {titleCase(order.paymentStatus)}</Text> : null}
                </View>
              </View>
              <Text style={styles.chevron}>›</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.emptyCard}><Text style={styles.emptyIcon}>✦</Text><Text style={styles.emptyTitle}>No orders just yet</Text><Text style={styles.stateText}>When you place an order, you'll find it right here.</Text><Button label="Explore menu" onPress={() => setScreen("home")} /></View>
      )}
    </View>
  );

  const renderOrderDetail = () => {
    if (!selectedOrder) return <View style={styles.contentPanel}><Text style={styles.emptyTitle}>Choose an order to see its details.</Text><Button label="View orders" onPress={() => void fetchOrders()} /></View>;
    const order = selectedOrder;
    const currentOrderStatus = String(orderStatus(order) || "").toUpperCase();
    const currentPaymentStatus = String(order.paymentStatus || "").toUpperCase();
    const canSubmitProof =
      currentOrderStatus !== "CANCELLED" &&
      ["PENDING", "FAILED"].includes(currentPaymentStatus);
    return (
      <View style={styles.contentPanel}>
        <Pressable onPress={() => { setScreen("orders"); setError(""); }} style={styles.backLink}><Text style={styles.backLinkText}>‹  Back to orders</Text></Pressable>
        <View style={styles.detailHeader}>
          <View><Text style={styles.orderEyebrow}>ORDER DETAILS</Text><Text style={styles.detailTitle}>#{order.orderNumber || orderId(order)}</Text><Text style={styles.orderMeta}>{orderDate(order)}</Text></View>
          <StatusPill label={titleCase(orderStatus(order))} />
        </View>
        <View style={[styles.checkoutColumns, wide && styles.checkoutColumnsWide]}>
          <View style={styles.card}>
            <Text style={styles.cardTitle}>What you ordered</Text>
            {(order.items || []).map((line, index) => (
              <View key={`${line.menuItemId || line.name || index}`} style={styles.orderLine}>
                <View style={styles.orderLineCopy}><Text style={styles.productName}>{line.name || "Menu item"}</Text><Text style={styles.productDescription}>Quantity · {line.quantity}</Text></View>
                {line.total !== undefined || line.price !== undefined ? (
                  <Text style={styles.lineTotal}>
                    {money(line.total !== undefined ? Number(line.total) : Number(line.price) * line.quantity)}
                  </Text>
                ) : null}
              </View>
            ))}
            {!order.items?.length ? <Text style={styles.stateText}>Order item details are not available.</Text> : null}
            <View style={[styles.summaryRow, styles.summaryTotal]}><Text style={styles.totalLabel}>Order total</Text><Text style={styles.totalValue}>{money(orderTotal(order))}</Text></View>
          </View>
          <View style={[styles.summaryCard, wide && styles.summaryCardWide]}>
            <Text style={styles.cardTitle}>Order status</Text>
            <Text style={styles.statusDescription}>Status: {titleCase(orderStatus(order))}</Text>
            <Text style={styles.statusDescription}>Payment: {titleCase(order.paymentStatus || "pending")}</Text>
            <Text style={styles.statusDescription}>Method: {order.paymentMethod ? titleCase(order.paymentMethod) : "—"}</Text>
            {order.fulfillmentType ? <Text style={styles.statusDescription}>{titleCase(order.fulfillmentType)} order</Text> : null}
            {String(order.paymentMethod).toLowerCase() === "upi" ? (
              <View style={styles.upiNote}>
                {currentPaymentStatus === "PAID" ? (
                  <Text style={styles.upiTitle}>UPI payment confirmed</Text>
                ) : currentPaymentStatus === "PENDING_VERIFICATION" ? (
                  <>
                    <Text style={styles.upiTitle}>UPI proof is awaiting verification</Text>
                    <Text style={styles.upiInstructions}>Payment is not confirmed until the Surya Food Hub team completes its review.</Text>
                  </>
                ) : canSubmitProof ? (
                  <>
                    <Text style={styles.upiTitle}>UPI payment is not yet confirmed</Text>
                    <Text style={styles.upiInstructions}>Payment status changes only after the Surya Food Hub team verifies your proof.</Text>
                    <Field label="Transaction reference (optional)" value={transactionReference} onChangeText={setTransactionReference} />
                    <Button label={proofName ? `Selected: ${proofName}` : "Choose payment screenshot"} kind="secondary" onPress={() => void selectProof()} compact />
                    {proofBase64 ? <Text style={styles.proofSelected}>JPEG screenshot ready to submit.</Text> : null}
                    <Button label={busy ? "Submitting…" : "Submit payment proof"} onPress={uploadProof} disabled={busy || !proofBase64} compact />
                  </>
                ) : (
                  <Text style={styles.upiInstructions}>Payment status: {titleCase(order.paymentStatus || "unknown")}. Contact the restaurant if you need help.</Text>
                )}
              </View>
            ) : null}
            {canCancel(order) ? <Button label={busy ? "Cancelling…" : "Cancel order"} kind="danger" onPress={() => cancelOrder(order)} disabled={busy} /> : null}
            <Button label={busy ? "Refreshing…" : "Refresh status"} kind="quiet" onPress={() => run(async () => { await refreshOrder(order.id); await loadOrders(); })} disabled={busy} />
          </View>
        </View>
      </View>
    );
  };

  if (!tokenReady && loading) {
    return <SafeAreaView style={styles.safe}><StatusBar style="dark" /><View style={styles.fullLoading}><Image source={LOCAL_LOGO} style={styles.loadingLogo} resizeMode="contain" /><ActivityIndicator color={COLORS.green} /><Text style={styles.stateText}>Welcome to Surya Food Hub…</Text></View></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="dark" />
      {renderHeader()}
      <ScrollView style={styles.pageScroll} contentContainerStyle={styles.pageContent} keyboardShouldPersistTaps="handled">
        <View style={[styles.appShell, wide && styles.appShellWide]}>
          {renderErrors()}
          {screen === "home" ? renderMenu() : null}
          {screen === "cart" ? renderCart() : null}
          {screen === "account" ? renderAccount() : null}
          {screen === "orders" ? renderOrders() : null}
          {screen === "order" ? renderOrderDetail() : null}
        </View>
        {renderFooter()}
      </ScrollView>
      {screen !== "cart" && screen !== "account" && screen !== "orders" && screen !== "order" && itemCount > 0 ? (
        <Pressable onPress={() => setScreen("cart")} style={[styles.mobileCartBar, { display: width < 700 ? "flex" : "none" }]}>
          <Text style={styles.mobileCartLabel}>{itemCount} item{itemCount === 1 ? "" : "s"} in your bag</Text>
          <Text style={styles.mobileCartTotal}>{money(subtotal)}   ·   View bag ›</Text>
        </Pressable>
      ) : null}
    </SafeAreaView>
  );
}

function Choice({ label, detail, selected, onPress }: { label: string; detail: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={[styles.choice, selected && styles.choiceSelected]}>
      <View style={[styles.radio, selected && styles.radioSelected]} />
      <View style={styles.choiceCopy}><Text style={styles.choiceLabel}>{label}</Text><Text style={styles.choiceDetail}>{detail}</Text></View>
    </Pressable>
  );
}

function SummaryLine({ label, value }: { label: string; value: string }) {
  return <View style={styles.summaryRow}><Text style={styles.summaryLabel}>{label}</Text><Text style={styles.summaryValue}>{value}</Text></View>;
}

function StatusPill({ label }: { label: string }) {
  return <View style={styles.statusPill}><Text style={styles.statusPillText}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.cream },
  header: { backgroundColor: COLORS.paper, borderBottomWidth: 1, borderBottomColor: COLORS.line, zIndex: 2 },
  headerInner: { width: "100%", maxWidth: 1240, minHeight: 82, alignSelf: "center", paddingHorizontal: 26, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  headerCompact: { minHeight: 66, paddingHorizontal: 16 },
  brand: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 },
  logo: { width: 56, height: 56 },
  brandName: { color: COLORS.green, fontSize: 19, fontWeight: "800", letterSpacing: -0.5 },
  brandTag: { color: COLORS.muted, fontSize: 11, marginTop: 3, letterSpacing: 0.2 },
  navigation: { flexDirection: "row", alignItems: "center", gap: 6 },
  mobileNavigation: { flexDirection: "row", justifyContent: "space-around", borderTopWidth: 1, borderTopColor: COLORS.line, paddingHorizontal: 8, paddingVertical: 7 },
  mobileNavLink: { paddingHorizontal: 18, paddingVertical: 8, borderRadius: 18 },
  navLink: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 20 },
  navLinkActive: { backgroundColor: "#edf4ee" },
  navText: { color: COLORS.muted, fontSize: 13, fontWeight: "600" },
  navTextActive: { color: COLORS.green, fontWeight: "700" },
  bagButton: { borderRadius: 22, paddingHorizontal: 18, paddingVertical: 12, backgroundColor: COLORS.green, marginLeft: 4 },
  bagText: { color: "#fff", fontWeight: "700", fontSize: 13 },
  pageScroll: { flex: 1 },
  pageContent: { flexGrow: 1 },
  appShell: { width: "100%", maxWidth: 1240, alignSelf: "center", paddingHorizontal: 24, paddingBottom: 44 },
  appShellWide: { paddingHorizontal: 34 },
  hero: { minHeight: 330, marginTop: 26, marginBottom: 42, padding: 42, borderRadius: 24, backgroundColor: "#f1eadc", flexDirection: "row", alignItems: "center", justifyContent: "space-between", overflow: "hidden" },
  heroCompact: { minHeight: 280, padding: 23, marginTop: 18, marginBottom: 32 },
  heroMedium: { padding: 30, minHeight: 300 },
  heroCopy: { width: "60%", maxWidth: 570 },
  heroCopyCompact: { width: "100%" },
  eyebrow: { color: "#a36529", fontWeight: "800", fontSize: 11, letterSpacing: 2, marginBottom: 15 },
  heroTitle: { color: COLORS.green, fontSize: 42, fontWeight: "800", letterSpacing: -1.7, lineHeight: 48 },
  heroTitleCompact: { fontSize: 34, lineHeight: 39, letterSpacing: -1.2 },
  heroSubtitle: { color: "#68776b", fontSize: 15, lineHeight: 23, marginTop: 13, marginBottom: 22, maxWidth: 430 },
  heroArt: { width: 230, height: 230, borderRadius: 120, backgroundColor: "#fcf7ec", alignItems: "center", justifyContent: "center", borderWidth: 12, borderColor: "#e7dac3" },
  heroArtMedium: { width: 195, height: 195 },
  heroLogo: { width: 155, height: 155 },
  heroArtCaption: { color: COLORS.green, fontSize: 10, fontWeight: "700", marginTop: -6 },
  menuArea: { paddingBottom: 20 },
  menuHeadingRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 },
  sectionTitleWrap: { marginBottom: 20 },
  sectionTitle: { fontSize: 27, color: COLORS.dark, fontWeight: "800", letterSpacing: -0.7 },
  sectionSubtitle: { marginTop: 5, color: COLORS.muted, fontSize: 14, lineHeight: 21 },
  closedBadge: { color: COLORS.red, backgroundColor: "#fae9e4", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, fontSize: 12, fontWeight: "700" },
  searchBox: { minHeight: 52, borderColor: COLORS.line, borderWidth: 1, borderRadius: 13, backgroundColor: COLORS.paper, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, marginBottom: 16 },
  searchIcon: { color: COLORS.muted, fontSize: 24, marginRight: 9 },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14, paddingVertical: 12 },
  clearSearch: { color: COLORS.green, fontWeight: "700", fontSize: 12, padding: 8 },
  categoryRow: { gap: 9, paddingBottom: 22, paddingRight: 14 },
  categoryPill: { borderRadius: 24, paddingHorizontal: 17, paddingVertical: 10, backgroundColor: "#f1eee7", borderWidth: 1, borderColor: "#f1eee7" },
  categoryPillSelected: { backgroundColor: COLORS.green, borderColor: COLORS.green },
  categoryText: { color: "#67746b", fontSize: 12, fontWeight: "700" },
  categoryTextSelected: { color: "#fff" },
  productGrid: { flexDirection: "row", flexWrap: "wrap", gap: 16 },
  productGridWide: { gap: 20 },
  productCard: { width: "100%", borderRadius: 17, backgroundColor: COLORS.paper, overflow: "hidden", borderWidth: 1, borderColor: "#eeece5" },
  productCardWide: { width: "31.7%", maxWidth: 380 },
  productCardMedium: { width: "48.5%" },
  productImageWrap: { height: 155, backgroundColor: "#f3eddf", position: "relative", alignItems: "center", justifyContent: "center" },
  productImage: { width: "100%", height: "100%" },
  foodPlaceholder: { alignItems: "center", justifyContent: "center", width: "100%", height: "100%", backgroundColor: "#f3eddf" },
  foodEmoji: { color: "#d89b55", fontSize: 47 },
  foodPlaceholderText: { color: "#9c8765", marginTop: 6, fontSize: 11, fontWeight: "600", letterSpacing: 0.4 },
  foodTag: { position: "absolute", left: 12, top: 12, flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "#ffffffed", paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12 },
  foodDot: { width: 7, height: 7, borderRadius: 4, borderWidth: 1, borderColor: "#26824b", backgroundColor: "#319b5b" },
  nonVegDot: { borderColor: "#c64c3a", backgroundColor: "#c64c3a" },
  foodTagText: { color: COLORS.text, fontSize: 10, fontWeight: "700" },
  productInfo: { padding: 17 },
  productCategory: { color: "#a36f36", fontSize: 10, fontWeight: "800", textTransform: "uppercase", letterSpacing: 1.1 },
  productName: { color: COLORS.text, fontSize: 17, fontWeight: "800", marginTop: 5 },
  productDescription: { color: COLORS.muted, fontSize: 12, lineHeight: 18, marginTop: 5 },
  productBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16 },
  productPrice: { color: COLORS.green, fontSize: 17, fontWeight: "800" },
  button: { minHeight: 46, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 11, alignItems: "center", justifyContent: "center", marginTop: 10 },
  buttonCompact: { minHeight: 37, paddingVertical: 9, paddingHorizontal: 14, marginTop: 0 },
  buttonPrimary: { backgroundColor: COLORS.green },
  buttonSecondary: { backgroundColor: "#e9f0e9", borderWidth: 1, borderColor: "#dbe7dc" },
  buttonQuiet: { backgroundColor: "#f4f2ed" },
  buttonDanger: { backgroundColor: "#fff0eb", borderWidth: 1, borderColor: "#f5d4cb" },
  buttonText: { color: "#fff", fontSize: 13, fontWeight: "800" },
  buttonTextDark: { color: COLORS.green },
  disabled: { opacity: 0.48 },
  contentPanel: { paddingTop: 38, paddingBottom: 28 },
  card: { backgroundColor: COLORS.paper, borderRadius: 16, borderWidth: 1, borderColor: COLORS.line, padding: 22, marginBottom: 17 },
  cardTitle: { color: COLORS.text, fontSize: 16, fontWeight: "800", marginBottom: 16 },
  checkoutColumns: { gap: 18 },
  checkoutColumnsWide: { flexDirection: "row", alignItems: "flex-start" },
  checkoutMain: { flex: 1 },
  summaryCard: { backgroundColor: COLORS.paper, borderColor: COLORS.line, borderWidth: 1, borderRadius: 16, padding: 22, marginBottom: 17, width: "100%" },
  summaryCardWide: { width: 330 },
  summaryRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8 },
  summaryLabel: { color: COLORS.muted, fontSize: 13 },
  summaryValue: { color: COLORS.text, fontSize: 13, fontWeight: "600" },
  summaryTotal: { borderTopWidth: 1, borderTopColor: COLORS.line, marginTop: 8, paddingTop: 15, marginBottom: 5 },
  totalLabel: { color: COLORS.text, fontSize: 15, fontWeight: "800" },
  totalValue: { color: COLORS.green, fontSize: 20, fontWeight: "800" },
  minimumHint: { color: COLORS.red, fontSize: 11, marginBottom: 9 },
  secureNote: { color: COLORS.muted, fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 12 },
  cartLine: { flexDirection: "row", alignItems: "center", minHeight: 78, paddingVertical: 13, gap: 13 },
  borderTop: { borderTopWidth: 1, borderTopColor: COLORS.line },
  cartThumb: { width: 52, height: 52, borderRadius: 12, backgroundColor: "#f3eddf", alignItems: "center", justifyContent: "center" },
  cartThumbIcon: { color: "#c28b4e", fontSize: 22 },
  cartItemCopy: { flex: 1, minWidth: 80 },
  quantityStepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  quantityButton: { width: 30, height: 30, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: "#f2f0e9" },
  quantityText: { color: COLORS.green, fontSize: 18, fontWeight: "700", lineHeight: 20 },
  quantityNumber: { color: COLORS.text, minWidth: 14, textAlign: "center", fontWeight: "700" },
  lineTotal: { color: COLORS.text, fontSize: 13, fontWeight: "700", minWidth: 54, textAlign: "right" },
  choiceRow: { flexDirection: "row", gap: 10, flexWrap: "wrap" },
  choice: { minWidth: 170, flex: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 13, borderWidth: 1, borderColor: COLORS.line, borderRadius: 12 },
  choiceSelected: { backgroundColor: "#f1f6f0", borderColor: "#a8c6aa" },
  radio: { width: 17, height: 17, borderRadius: 9, borderWidth: 1.5, borderColor: "#a2aaa3" },
  radioSelected: { borderColor: COLORS.green, borderWidth: 5 },
  choiceCopy: { flex: 1 },
  choiceLabel: { color: COLORS.text, fontSize: 12, fontWeight: "800" },
  choiceDetail: { color: COLORS.muted, fontSize: 10, marginTop: 3, lineHeight: 14 },
  paymentTitle: { marginTop: 22, marginBottom: 12 },
  paymentOptions: { gap: 9 },
  addressChoices: { marginTop: 22 },
  subheadingRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  fieldLabel: { color: COLORS.text, fontSize: 12, fontWeight: "700", marginBottom: 7 },
  inlineLink: { color: COLORS.green, fontSize: 12, fontWeight: "800", padding: 5 },
  addressChoice: { flexDirection: "row", gap: 10, alignItems: "center", borderWidth: 1, borderColor: COLORS.line, borderRadius: 11, padding: 13, marginTop: 8 },
  addressChoiceSelected: { borderColor: "#9bb99d", backgroundColor: "#f5f8f3" },
  addressCopy: { flex: 1 },
  addressName: { color: COLORS.text, fontWeight: "800", fontSize: 12 },
  addressText: { color: COLORS.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
  upiNote: { flexDirection: "row", gap: 13, alignItems: "center", backgroundColor: "#f5f3eb", borderRadius: 12, padding: 13, marginTop: 13, flexWrap: "wrap" },
  upiQr: { width: 86, height: 86, backgroundColor: "#fff", borderRadius: 7 },
  upiCopy: { flex: 1, minWidth: 180 },
  upiTitle: { color: COLORS.text, fontWeight: "800", fontSize: 12, marginBottom: 4 },
  upiId: { color: COLORS.green, fontSize: 12, fontWeight: "700", marginBottom: 3 },
  upiInstructions: { color: COLORS.muted, fontSize: 11, lineHeight: 16, marginTop: 3 },
  emptyCard: { alignItems: "center", justifyContent: "center", backgroundColor: COLORS.paper, borderWidth: 1, borderColor: COLORS.line, borderRadius: 17, padding: 38, marginTop: 4, minHeight: 210 },
  emptyIcon: { color: "#c79250", fontSize: 36, marginBottom: 8 },
  emptyTitle: { color: COLORS.text, fontWeight: "800", fontSize: 17, textAlign: "center", marginBottom: 7 },
  stateText: { color: COLORS.muted, fontSize: 13, lineHeight: 20, textAlign: "center", marginVertical: 5 },
  stateBox: { alignItems: "center", padding: 42 },
  authCard: { backgroundColor: COLORS.paper, borderWidth: 1, borderColor: COLORS.line, borderRadius: 17, padding: 24, maxWidth: 500 },
  authCardWide: { width: 500, alignSelf: "center" },
  authTabs: { flexDirection: "row", backgroundColor: "#f2f0e9", borderRadius: 11, padding: 4, marginBottom: 19 },
  authTab: { flex: 1, padding: 11, alignItems: "center", borderRadius: 8 },
  authTabActive: { backgroundColor: "#fff", shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 4, elevation: 1 },
  authTabText: { color: COLORS.muted, fontSize: 12, fontWeight: "700" },
  authTabTextActive: { color: COLORS.green },
  field: { flex: 1, marginBottom: 14, minWidth: 110 },
  input: { minHeight: 45, paddingHorizontal: 12, paddingVertical: 11, borderWidth: 1, borderColor: COLORS.line, borderRadius: 10, color: COLORS.text, fontSize: 13, backgroundColor: "#fff" },
  inputMultiline: { minHeight: 76, textAlignVertical: "top" },
  twoFields: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  accountLayout: { gap: 2 },
  addressForm: { marginTop: 15, padding: 14, borderRadius: 12, backgroundColor: "#faf9f5", borderWidth: 1, borderColor: COLORS.line },
  addressCoordinateHint: { color: COLORS.muted, fontSize: 11, marginBottom: 9 },
  inlineActions: { flexDirection: "row", gap: 9, alignItems: "center" },
  savedAddress: { flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: 1, borderTopColor: COLORS.line, paddingVertical: 15 },
  addressIcon: { width: 39, height: 39, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f4eb" },
  addressIconText: { color: COLORS.green, fontSize: 20 },
  addressActions: { flexDirection: "row", gap: 4 },
  deleteLink: { color: COLORS.red, fontSize: 12, fontWeight: "700", padding: 5 },
  orderList: { gap: 12 },
  orderCard: { flexDirection: "row", alignItems: "center", gap: 14, backgroundColor: COLORS.paper, borderColor: COLORS.line, borderWidth: 1, borderRadius: 15, padding: 16 },
  orderCardIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: "#f3eddf", alignItems: "center", justifyContent: "center" },
  orderIconText: { color: "#bf8b4e", fontSize: 22 },
  orderCardBody: { flex: 1 },
  orderName: { color: COLORS.text, fontSize: 14, fontWeight: "800" },
  orderPrice: { color: COLORS.green, fontSize: 15, fontWeight: "800" },
  orderMeta: { color: COLORS.muted, fontSize: 11, marginTop: 4 },
  statusLine: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 8, flexWrap: "wrap" },
  statusPill: { borderRadius: 15, backgroundColor: "#edf4e8", paddingHorizontal: 10, paddingVertical: 5 },
  statusPillText: { color: COLORS.green, fontSize: 10, fontWeight: "800" },
  paymentStatus: { color: COLORS.muted, fontSize: 10 },
  chevron: { color: "#9aa59c", fontSize: 25, marginHorizontal: 3 },
  backLink: { alignSelf: "flex-start", paddingVertical: 10, paddingRight: 15 },
  backLinkText: { color: COLORS.green, fontWeight: "700", fontSize: 13 },
  detailHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#f1eadc", borderRadius: 15, padding: 20, marginVertical: 12 },
  orderEyebrow: { color: "#a36529", fontSize: 10, fontWeight: "800", letterSpacing: 1.5 },
  detailTitle: { color: COLORS.green, fontSize: 23, fontWeight: "800", marginTop: 3 },
  orderLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 14, borderTopWidth: 1, borderTopColor: COLORS.line },
  orderLineCopy: { flex: 1 },
  statusDescription: { color: COLORS.muted, fontSize: 12, lineHeight: 20 },
  proofSelected: { color: COLORS.green, fontSize: 11, marginTop: 8 },
  footer: { alignItems: "center", paddingVertical: 26, borderTopWidth: 1, borderTopColor: "#eee9df", backgroundColor: "#f7f2e8" },
  footerBrand: { color: COLORS.green, fontSize: 14, fontWeight: "800" },
  footerText: { color: COLORS.muted, fontSize: 11, marginTop: 5 },
  mobileCartBar: { display: "none", backgroundColor: COLORS.green, paddingHorizontal: 20, paddingVertical: 13, flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  mobileCartLabel: { color: "#fff", fontSize: 12, fontWeight: "700" },
  mobileCartTotal: { color: "#fff", fontSize: 12, fontWeight: "800" },
  alert: { flexDirection: "row", alignItems: "center", borderRadius: 11, paddingHorizontal: 14, paddingVertical: 11, marginTop: 18, marginBottom: 1 },
  alertError: { backgroundColor: "#fbece7", borderColor: "#f4d8cf", borderWidth: 1 },
  alertSuccess: { backgroundColor: "#edf5e9", borderColor: "#d7e8ce", borderWidth: 1 },
  alertText: { flex: 1, fontSize: 12, lineHeight: 18 },
  alertErrorText: { color: "#984435" },
  alertSuccessText: { color: COLORS.green },
  alertClose: { paddingHorizontal: 5 },
  fullLoading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 13 },
  loadingLogo: { width: 100, height: 100, marginBottom: 4 },
});
