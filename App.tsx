import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  BackHandler,
  Image,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ViewStyle,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import { StatusBar } from "expo-status-bar";
import * as ImagePicker from "expo-image-picker";
import { manipulateAsync, SaveFormat } from "expo-image-manipulator";
import * as Location from "expo-location";
import * as Clipboard from "expo-clipboard";
import { App as CapacitorApp } from "@capacitor/app";
import { Capacitor, type PluginListenerHandle } from "@capacitor/core";
import {
  Address,
  api,
  ApiError,
  CustomerConfig,
  HomeBanner,
  CustomerNotification,
  CustomerOrder,
  CustomerUser,
  MenuCategory,
  MenuItem,
  PromotionalCampaign,
  getApiBaseUrl,
  setApiAuthExpiredHandler,
  setApiRefreshToken,
  setApiToken,
} from "./src/api";
import LoadingAnimation from "./src/LoadingAnimation";
import { clearCart, clearRefreshToken, clearToken, clearWishlist, readCart, readRefreshToken, readToken, readWishlist, saveCart, saveRefreshToken, saveToken, saveWishlist } from "./src/storage";

type Screen = "home" | "cart" | "account" | "orders" | "order" | "item" | "notifications" | "orderConfirmed" | "wishlist" | "offers";
type FoodTypeFilter = "all" | "veg" | "nonVeg";
const SCREENS: Screen[] = ["home", "cart", "account", "orders", "order", "item", "notifications", "orderConfirmed", "wishlist", "offers"];
const MAX_ITEM_QUANTITY = 5;
type Cart = Record<string, { item: MenuItem; quantity: number }>;
type PaymentMethod = "pay_at_restaurant" | "cash_on_delivery" | "upi";
type CampaignValidation = { signature: string; discountAmount: number; code: string };
type WelcomeOfferValidation = {
  signature: string;
  campaignId: string | null;
  name: string | null;
  discountAmount: number;
  discountTarget: "order_subtotal" | "delivery_fee" | null;
  allowWithGeneralDiscount: boolean;
  eligible: boolean;
  reason: string | null;
  message: string | null;
};

function localScheduleToIso(value: string) {
  if (!value.trim()) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function HomeBannerCarousel({
  banners,
  compact,
  narrow,
  medium,
  windowWidth,
  onExploreMenu,
}: {
  banners: HomeBanner[];
  compact: boolean;
  narrow: boolean;
  medium: boolean;
  windowWidth: number;
  onExploreMenu: () => void;
}) {
  const scrollRef = useRef<ScrollView>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const horizontalPadding = windowWidth < 380 ? 28 : windowWidth < 620 ? 36 : windowWidth < 900 ? 48 : 68;
  const bannerWidth = Math.max(0, Math.min(windowWidth - horizontalPadding, 1172));
  const bannerHeight = compact
    ? Math.max(150, Math.min(205, bannerWidth * 0.53))
    : Math.max(240, Math.min(490, bannerWidth * 0.425));
  const slides = banners.length
    ? banners.map((banner) => ({ ...banner, isDefault: false as const }))
    : [{ id: "default-home-banner", isDefault: true as const }];

  useEffect(() => {
    setActiveIndex(0);
    scrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [banners, bannerWidth]);

  useEffect(() => {
    if (slides.length < 2 || bannerWidth <= 0) return;
    const timer = setInterval(() => {
      setActiveIndex((current) => {
        const next = (current + 1) % slides.length;
        scrollRef.current?.scrollTo({ x: next * bannerWidth, animated: true });
        return next;
      });
    }, 5500);
    return () => clearInterval(timer);
  }, [slides.length, bannerWidth]);

  if (!slides.length) return null;

  return (
    <View style={styles.homeBannerCarousel}>
      <ScrollView
        ref={scrollRef}
        horizontal
        pagingEnabled
        snapToInterval={bannerWidth}
        decelerationRate="fast"
        disableIntervalMomentum
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={(event) => {
          if (bannerWidth > 0) setActiveIndex(Math.round(event.nativeEvent.contentOffset.x / bannerWidth));
        }}
        style={{ width: bannerWidth }}
      >
        {slides.map((slide) => (
          <View key={slide.id} style={{ width: bannerWidth, height: bannerHeight }}>
            {slide.isDefault ? (
              <View style={[styles.homeBannerDefaultSlide, { height: bannerHeight, padding: compact ? 19 : 38 }]}>
                <View style={[styles.heroCopy, compact && styles.heroCopyCompact]}>
                  <Text style={[styles.eyebrow, compact && styles.bannerEyebrowCompact]}>A LITTLE JOY, SERVED FRESH</Text>
                  <Text style={[styles.heroTitle, compact && styles.bannerTitleCompact]}>Comfort food,{ "\n" }made for sharing.</Text>
                  {!narrow && <Text style={[styles.heroSubtitle, compact && styles.bannerSubtitleCompact]}>Find your favourites and bring something delicious to the table.</Text>}
                  <Button label="Explore the menu  ↓" onPress={onExploreMenu} compact />
                </View>
                {!compact ? <View style={[styles.heroArt, medium && styles.heroArtMedium]}>
                  <Image source={LOCAL_LOGO} style={styles.heroLogo} resizeMode="contain" />
                  <Text style={styles.heroArtCaption}>Made fresh. Loved always.</Text>
                </View> : null}
              </View>
            ) : (
              <Image
                accessibilityLabel={slide.altText || slide.title}
                source={{
                  uri: `${getApiBaseUrl()}${compact && slide.mobileImageUrl ? slide.mobileImageUrl : slide.imageUrl}`,
                }}
                style={styles.homeBannerImage}
                resizeMode="cover"
              />
            )}
          </View>
        ))}
      </ScrollView>
      {slides.length > 1 ? (
        <View style={styles.homeBannerDots} accessibilityLabel="Home banner slides">
          {slides.map((slide, index) => (
            <Pressable
              key={`banner-dot-${slide.id}`}
              accessibilityRole="button"
              accessibilityLabel={`Show banner ${index + 1} of ${slides.length}`}
              accessibilityState={{ selected: activeIndex === index }}
              onPress={() => {
                setActiveIndex(index);
                scrollRef.current?.scrollTo({ x: index * bannerWidth, animated: true });
              }}
              style={[styles.homeBannerDot, activeIndex === index && styles.homeBannerDotActive]}
            />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function matchesFoodTypeFilter(foodType: MenuItem["foodType"], filter: FoodTypeFilter) {
  if (filter === "all") return true;
  const normalizedFoodType = String(foodType || "").toUpperCase().replace(/[^A-Z]/g, "");
  if (filter === "veg") return normalizedFoodType === "VEG";
  return normalizedFoodType === "NONVEG" || normalizedFoodType === "EGG";
}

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
type WebScrollViewStyle = ViewStyle & { overscrollBehaviorY: "contain" };
const WEB_SCROLL_VIEW_STYLE: WebScrollViewStyle = { overscrollBehaviorY: "contain" };
const LOCAL_LOGO = require("./assets/sfh-logo.png");
const SHOW_PASSWORD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill-rule="evenodd" clip-rule="evenodd" d="M12 6C8.76722 6 5.95965 8.31059 4.2048 11.7955C4.17609 11.8526 4.15483 11.8948 4.1369 11.9316C4.12109 11.964 4.11128 11.9853 4.10486 12C4.11128 12.0147 4.12109 12.036 4.1369 12.0684C4.15483 12.1052 4.17609 12.1474 4.2048 12.2045C5.95965 15.6894 8.76722 18 12 18C15.2328 18 18.0404 15.6894 19.7952 12.2045C19.8239 12.1474 19.8452 12.1052 19.8631 12.0684C19.8789 12.036 19.8888 12.0147 19.8952 12C19.8888 11.9853 19.8789 11.964 19.8631 11.9316C19.8452 11.8948 19.8239 11.8526 19.7952 11.7955C18.0404 8.31059 15.2328 6 12 6ZM2.41849 10.896C4.35818 7.04403 7.7198 4 12 4C16.2802 4 19.6419 7.04403 21.5815 10.896C21.5886 10.91 21.5958 10.9242 21.6032 10.9389C21.6945 11.119 21.8124 11.3515 21.8652 11.6381C21.9071 11.8661 21.9071 12.1339 21.8652 12.3619C21.8124 12.6485 21.6945 12.8811 21.6032 13.0611C21.5958 13.0758 21.5886 13.09 21.5815 13.104C19.6419 16.956 16.2802 20 12 20C7.7198 20 4.35818 16.956 2.41849 13.104C2.41148 13.09 2.40424 13.0758 2.39682 13.0611C2.3055 12.881 2.18759 12.6485 2.13485 12.3619C2.09291 12.1339 2.09291 11.8661 2.13485 11.6381C2.18759 11.3515 2.3055 11.119 2.39682 10.9389C2.40424 10.9242 2.41148 10.91 2.41849 10.896ZM12 10C10.8954 10 10 10.8954 10 12C10 13.1046 10.8954 14 12 14C13.1046 14 14 13.1046 14 12C14 10.8954 13.1046 10 12 10ZM8.00002 12C8.00002 9.79086 9.79088 8 12 8C14.2092 8 16 9.79086 16 12C16 14.2091 14.2092 16 12 16C9.79088 16 8.00002 14.2091 8.00002 12Z" fill="#0F1729"/></svg>`;
const HIDE_PASSWORD_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><path d="M876.8 156.8c0-9.6-3.2-16-9.6-22.4-6.4-6.4-12.8-9.6-22.4-9.6-9.6 0-16 3.2-22.4 9.6L736 220.8c-64-32-137.6-51.2-224-60.8-160 16-288 73.6-377.6 176C44.8 438.4 0 496 0 512s48 73.6 134.4 176c22.4 25.6 44.8 48 73.6 67.2l-86.4 89.6c-6.4 6.4-9.6 12.8-9.6 22.4 0 9.6 3.2 16 9.6 22.4 6.4 6.4 12.8 9.6 22.4 9.6 9.6 0 16-3.2 22.4-9.6l704-710.4c3.2-6.4 6.4-12.8 6.4-22.4Zm-646.4 528c-76.8-70.4-128-128-153.6-172.8 28.8-48 80-105.6 153.6-172.8C304 272 400 230.4 512 224c64 3.2 124.8 19.2 176 44.8l-54.4 54.4C598.4 300.8 560 288 512 288c-64 0-115.2 22.4-160 64s-64 96-64 160c0 48 12.8 89.6 35.2 124.8L256 707.2c-9.6-6.4-19.2-16-25.6-22.4Zm140.8-96c-12.8-22.4-19.2-48-19.2-76.8 0-44.8 16-83.2 48-112 32-28.8 67.2-48 112-48 28.8 0 54.4 6.4 73.6 19.2L371.2 588.8ZM889.599 336c-12.8-16-28.8-28.8-41.6-41.6l-48 48c73.6 67.2 124.8 124.8 150.4 169.6-28.8 48-80 105.6-153.6 172.8-73.6 67.2-172.8 108.8-284.8 115.2-51.2-3.2-99.2-12.8-140.8-28.8l-48 48c57.6 22.4 118.4 38.4 188.8 44.8 160-16 288-73.6 377.6-176C979.199 585.6 1024 528 1024 512s-48.001-73.6-134.401-176Z" fill="#000000"/><path d="M511.998 672c-12.8 0-25.6-3.2-38.4-6.4l-51.2 51.2c28.8 12.8 57.6 19.2 89.6 19.2 64 0 115.2-22.4 160-64 41.6-41.6 64-96 64-160 0-32-6.4-64-19.2-89.6l-51.2 51.2c3.2 12.8 6.4 25.6 6.4 38.4 0 44.8-16 83.2-48 112-32 28.8-67.2 48-112 48Z" fill="#000000"/></svg>`;
const BELL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 22a2.5 2.5 0 0 0 2.45-2h-4.9A2.5 2.5 0 0 0 12 22Zm7-5.5-1.7-2V9a5.3 5.3 0 0 0-4.3-5.2V3a1 1 0 1 0-2 0v.8A5.3 5.3 0 0 0 6.7 9v5.5l-1.7 2A1.25 1.25 0 0 0 6 18.5h12a1.25 1.25 0 0 0 .97-2Z" fill="currentColor"/></svg>`;
const HEART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M12 21.1 10.55 19.8C5.4 15.15 2 12.08 2 8.32 2 5.25 4.42 2.9 7.5 2.9c1.74 0 3.41.81 4.5 2.08A6.04 6.04 0 0 1 16.5 2.9c3.08 0 5.5 2.35 5.5 5.42 0 3.76-3.4 6.83-8.55 11.48L12 21.1Z" fill="currentColor"/></svg>`;
const MENU_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v14H4z"/><path d="M8 9h8M8 12h8M8 15h5"/></svg>`;
const ORDERS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.75h12a1.5 1.5 0 0 1 1.5 1.5v15L17 18l-3 2.25L11 18 8 20.25 4.5 18V5.25A1.5 1.5 0 0 1 6 3.75Z"/><path d="M8 8h8M8 11.5h8M8 15h4"/></svg>`;
const ACCOUNT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>`;
const OFFERS_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20.5 13.5 13.5 20.5a2.1 2.1 0 0 1-3 0L3.5 13.5v-10h10l7 7a2.1 2.1 0 0 1 0 3Z"/><circle cx="8" cy="8" r="1"/></svg>`;
const PRICE_SORT_ASC_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h8M4 11h6M4 16h4M18 19V5m0 0-4 4m4-4 4 4"/></svg>`;
const PRICE_SORT_DESC_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h8M4 11h6M4 16h4M18 5v14m0 0-4-4m4 4 4-4"/></svg>`;
const PRICE_SORT_NEUTRAL_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h8M4 11h6M4 16h4M18 8V5m0 0-3 3m3-3 3 3m-3 8v3m0 0-3-3m3 3 3-3"/></svg>`;

type MobileNavId = "home" | "orders" | "notifications" | "wishlist" | "account" | "offers";

function MobileNavButton({
  id,
  label,
  icon,
  active,
  unreadCount,
  onPress,
}: {
  id: MobileNavId;
  label: string;
  icon: string;
  active: boolean;
  unreadCount: number;
  onPress: () => void;
}) {
  const progress = useRef(new Animated.Value(active ? 1 : 0)).current;
  useEffect(() => {
    const animation = Animated.spring(progress, {
      toValue: active ? 1 : 0,
      speed: 22,
      bounciness: 3,
      useNativeDriver: Platform.OS !== "web",
    });
    animation.start();
    return () => animation.stop();
  }, [active, progress]);

  const accessibilityLabel = id === "notifications" && unreadCount
    ? `Notifications, ${unreadCount} unread`
    : label;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={styles.mobileNavLink}
    >
      <View style={styles.mobileNavIconWrap}>
        <Animated.View
          pointerEvents="none"
          style={[
            styles.mobileNavActivePill,
            {
              opacity: progress,
              transform: [{
                scale: progress.interpolate({ inputRange: [0, 1], outputRange: [0.78, 1] }),
              }],
            },
          ]}
        />
        <SvgXml xml={icon} width={21} height={21} color={active ? COLORS.paper : COLORS.muted} />
        {id === "notifications" && unreadCount > 0 ? (
          <Text style={styles.mobileNavBadge}>{unreadCount > 99 ? "99+" : unreadCount}</Text>
        ) : null}
      </View>
      <Text numberOfLines={1} style={[styles.mobileNavText, active && styles.mobileNavTextActive]}>{label}</Text>
    </Pressable>
  );
}

const money = (value?: number | string) =>
  `₹${Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
const dateFormatter = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});
const timeFormatter = new Intl.DateTimeFormat("en-US", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: true,
});
const formatDateTime = (value?: string | null) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${dateFormatter.format(date)} · ${timeFormatter.format(date)}`;
};
const orderId = (order: CustomerOrder) => String(order.id);
const orderTotal = (order: CustomerOrder) => Number(order.totalAmount || 0);
const orderStatus = (order: CustomerOrder) => order.orderStatus;
const orderDate = (order: CustomerOrder) => formatDateTime(order.createdAt);
const normalizedOrderStatus = (order: CustomerOrder) => String(orderStatus(order) || "PENDING").toUpperCase();
const orderMatchesFilter = (
  order: CustomerOrder,
  filter: "all" | "active" | "completed" | "cancelled",
) => {
  const status = normalizedOrderStatus(order);
  if (filter === "completed") return status === "COMPLETED";
  if (filter === "cancelled") return status === "CANCELLED";
  if (filter === "active") return status !== "COMPLETED" && status !== "CANCELLED";
  return true;
};
const titleCase = (value?: string) =>
  (value || "pending").replace(/[_-]/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const errorText = (error: unknown) =>
  error instanceof ApiError ? error.message : error instanceof Error ? error.message : "Something went wrong. Please try again.";
const nextIdempotencyKey = () => `sfh-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function menuItemsById(categories: MenuCategory[]) {
  return new Map(categories.flatMap((category) => category.items.map((item) => [String(item.id), item] as const)));
}

function refreshCartItems(cart: Cart, categories: MenuCategory[]): Cart {
  const catalog = menuItemsById(categories);
  return Object.fromEntries(Object.entries(cart).map(([id, entry]) => {
    const current = catalog.get(id);
    return [id, {
      item: current || { ...entry.item, available: false },
      quantity: Math.min(MAX_ITEM_QUANTITY, entry.quantity),
    }];
  }));
}

function mergeCarts(base: Cart, added: Cart, categories: MenuCategory[]): Cart {
  const result = refreshCartItems(base, categories);
  for (const [id, entry] of Object.entries(refreshCartItems(added, categories))) {
    const existing = result[id];
    result[id] = {
      item: entry.item.available ? entry.item : existing?.item || entry.item,
      quantity: Math.min(MAX_ITEM_QUANTITY, (existing?.quantity || 0) + entry.quantity),
    };
  }
  return result;
}

function cartFromRemote(
  items: Array<{ menuItemId: string; quantity: number }>,
  cached: Cart,
  categories: MenuCategory[],
): Cart {
  const catalog = menuItemsById(categories);
  return Object.fromEntries(items.map(({ menuItemId, quantity }) => {
    const id = String(menuItemId);
    const item = catalog.get(id) || cached[id]?.item || {
      id,
      name: "Previously selected menu item",
      price: 0,
      categoryId: "",
      available: false,
    };
    return [id, { item, quantity: Math.min(MAX_ITEM_QUANTITY, quantity) }];
  }));
}

function cartRequestItems(cart: Cart) {
  return Object.values(cart).map(({ item, quantity }) => ({
    menuItemId: item.id,
    quantity,
  }));
}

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
  allowPasswordToggle = false,
  keyboardType,
  multiline,
  maxLength,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  secureTextEntry?: boolean;
  allowPasswordToggle?: boolean;
  keyboardType?: "default" | "email-address" | "phone-pad" | "decimal-pad";
  multiline?: boolean;
  maxLength?: number;
}) {
  const [passwordVisible, setPasswordVisible] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <View style={allowPasswordToggle ? styles.passwordInputWrap : undefined}>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder || label}
          placeholderTextColor="#a5aaa5"
          secureTextEntry={secureTextEntry && !passwordVisible}
          keyboardType={keyboardType}
          autoCapitalize={keyboardType === "email-address" || secureTextEntry ? "none" : "sentences"}
          multiline={multiline}
          maxLength={maxLength}
          style={[styles.input, multiline && styles.inputMultiline, allowPasswordToggle && styles.passwordInput]}
        />
        {allowPasswordToggle ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={passwordVisible ? "Hide password" : "Show password"}
            accessibilityState={{ selected: passwordVisible }}
            onPress={() => setPasswordVisible((visible) => !visible)}
            style={styles.passwordToggle}
          >
            <SvgXml xml={passwordVisible ? SHOW_PASSWORD_SVG : HIDE_PASSWORD_SVG} width={18} height={18} />
          </Pressable>
        ) : null}
      </View>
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
  const narrow = width < 380;
  const medium = width >= 620 && width < 900;
  const [screen, setScreenState] = useState<Screen>("home");
  const screenRef = useRef<Screen>("home");
  const screenHistoryRef = useRef<Screen[]>(["home"]);
  const screenHistoryIndexRef = useRef(0);
  const screenTransition = useRef(new Animated.Value(1)).current;
  const [config, setConfig] = useState<CustomerConfig | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [homeBanners, setHomeBanners] = useState<HomeBanner[]>([]);
  const [campaigns, setCampaigns] = useState<PromotionalCampaign[]>([]);
  const [membership, setMembership] = useState<{ tier: string | null; qualifyingOrders: number; qualifyingSpend: number; segments: string[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [webPullDistance, setWebPullDistance] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<"recommended" | "priceLow" | "priceHigh" | "name">("recommended");
  const [filterSheetVisible, setFilterSheetVisible] = useState(false);
  const [priceFilter, setPriceFilter] = useState<"all" | "under99" | "99to199" | "200plus">("all");
  const [ratingFilter, setRatingFilter] = useState<"all" | "top">("all");
  const [offerFilter, setOfferFilter] = useState<"all" | "offers" | "combo">("all");
  const [wishlist, setWishlist] = useState<Set<string>>(new Set());
  const [wishlistReady, setWishlistReady] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [foodTypeFilter, setFoodTypeFilter] = useState<FoodTypeFilter>("all");
  const [cart, setCart] = useState<Cart>({});
  const [cartReady, setCartReady] = useState(false);
  const [cartStorageError, setCartStorageError] = useState<{ userId?: string } | null>(null);
  const [confirmClearCart, setConfirmClearCart] = useState(false);
  const [tokenReady, setTokenReady] = useState(false);
  const [user, setUser] = useState<CustomerUser | null>(null);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [orderSearch, setOrderSearch] = useState("");
  const [orderFilter, setOrderFilter] = useState<"all" | "active" | "completed" | "cancelled">("all");
  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [selectedOrder, setSelectedOrder] = useState<CustomerOrder | null>(null);
  const [selectedMenuItem, setSelectedMenuItem] = useState<MenuItem | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authForm, setAuthForm] = useState({
    first_name: "",
    last_name: "",
    email: "",
    phone_number: "",
    birth_date: "",
    password: "",
  });
  const [profileForm, setProfileForm] = useState({ first_name: "", last_name: "", email: "", phone_number: "", birth_date: "" });
  const [addressForm, setAddressForm] = useState({
    label: "",
    address_type: "home" as "home" | "work" | "other",
    recipient_name: "",
    address_line_1: "",
    address_line_2: "",
    building_name: "",
    landmark: "",
    area: "",
    district: "",
    city: "",
    state: "",
    country: "India",
    postal_code: "",
    phone_number: "",
    latitude: "",
    longitude: "",
    location_accuracy: "",
    location_timestamp: "",
    is_default: false,
  });
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [showAddressForm, setShowAddressForm] = useState(false);
  const [returnToCheckout, setReturnToCheckout] = useState(false);
  const [fulfillment, setFulfillment] = useState<"pickup" | "delivery">("pickup");
  const [payment, setPayment] = useState<PaymentMethod>("pay_at_restaurant");
  const [checkoutAddress, setCheckoutAddress] = useState<string>("");
  const [deliveryInstructions, setDeliveryInstructions] = useState("");
  const [scheduledOrder, setScheduledOrder] = useState(false);
  const [scheduledAtLocal, setScheduledAtLocal] = useState("");
  const [campaignCodeInput, setCampaignCodeInput] = useState("");
  const [campaignValidation, setCampaignValidation] = useState<CampaignValidation | null>(null);
  const [welcomeOfferValidation, setWelcomeOfferValidation] = useState<WelcomeOfferValidation | null>(null);
  const [welcomeOfferError, setWelcomeOfferError] = useState("");
  const [welcomeOfferLoading, setWelcomeOfferLoading] = useState(false);
  const [transactionReference, setTransactionReference] = useState("");
  const [proofName, setProofName] = useState("");
  const [proofBase64, setProofBase64] = useState("");
  const [proofType, setProofType] = useState<"image/jpeg" | "image/png" | "image/webp">("image/jpeg");
  const [cancelConfirmationOpen, setCancelConfirmationOpen] = useState(false);
  const checkoutAttempt = useRef<{ signature: string; key: string } | null>(null);
  const cartSync = useRef<Promise<void>>(Promise.resolve());
  const cartRevision = useRef(0);
  const refreshInProgress = useRef(false);
  const scrollOffset = useRef(0);
  const webPullStartY = useRef<number | null>(null);
  const webPullStartX = useRef<number | null>(null);
  const webPullDistanceRef = useRef(0);

  useEffect(() => {
    screenTransition.setValue(0.94);
    const animation = Animated.timing(screenTransition, {
      toValue: 1,
      duration: 180,
      useNativeDriver: Platform.OS !== "web",
    });
    animation.start();
    return () => animation.stop();
  }, [screen, screenTransition]);

  const setScreen = (nextScreen: Screen) => {
    if (screenRef.current === nextScreen) return;
    const nextIndex = screenHistoryIndexRef.current + 1;
    screenHistoryRef.current = screenHistoryRef.current.slice(0, nextIndex);
    screenHistoryRef.current[nextIndex] = nextScreen;
    screenHistoryIndexRef.current = nextIndex;
    screenRef.current = nextScreen;
    setScreenState(nextScreen);
    if (Platform.OS === "web" && typeof window !== "undefined") {
      const currentState = window.history.state;
      const stateObject = currentState && typeof currentState === "object" ? currentState : {};
      window.history.pushState({ ...stateObject, sfhBitesScreen: nextScreen, sfhBitesIndex: nextIndex }, "", window.location.href);
    }
  };

  const goBack = useCallback(() => {
    const previousIndex = screenHistoryIndexRef.current - 1;
    if (previousIndex < 0) return false;
    const previousScreen = screenHistoryRef.current[previousIndex];
    if (!previousScreen) return false;
    screenHistoryIndexRef.current = previousIndex;
    screenRef.current = previousScreen;
    setScreenState(previousScreen);
    return true;
  }, []);

  const backSwipeResponder = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, gesture) => {
      const startedAtEdge = gesture.x0 <= 28 || gesture.x0 >= width - 28;
      const swipedBack = (gesture.x0 <= 28 && gesture.dx > 55) ||
        (gesture.x0 >= width - 28 && gesture.dx < -55);
      return Platform.OS !== "web" && startedAtEdge && swipedBack && Math.abs(gesture.dy) < 65;
    },
    onPanResponderRelease: () => {
      goBack();
    },
  }), [goBack, width]);

  useEffect(() => {
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    const currentState = window.history.state;
    const stateObject = currentState && typeof currentState === "object" ? currentState : {};
    window.history.replaceState({ ...stateObject, sfhBitesScreen: "home", sfhBitesIndex: 0 }, "", window.location.href);
    const handlePopState = (event: PopStateEvent) => {
      const state = event.state as { sfhBitesScreen?: unknown; sfhBitesIndex?: unknown } | null;
      if (!state || !SCREENS.some((candidate) => candidate === state.sfhBitesScreen) ||
          typeof state.sfhBitesIndex !== "number" || state.sfhBitesIndex < 0) return;
      const nextScreen = state.sfhBitesScreen as Screen;
      screenHistoryRef.current[state.sfhBitesIndex] = nextScreen;
      screenHistoryIndexRef.current = state.sfhBitesIndex;
      screenRef.current = nextScreen;
      setScreenState(nextScreen);
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", goBack);
    return () => subscription.remove();
  }, [goBack]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== "android") return;
    let active = true;
    let subscription: PluginListenerHandle | undefined;
    void CapacitorApp.addListener("backButton", () => {
      if (!goBack()) void CapacitorApp.exitApp();
    }).then((listener) => {
      if (active) subscription = listener;
      else void listener.remove();
    }).catch((listenerError: unknown) => {
      console.error("Failed to register the Android back-button listener.", listenerError);
    });
    return () => {
      active = false;
      if (subscription) void subscription.remove();
    };
  }, [goBack]);

  const reloadMenu = useCallback(async (applyCheckoutDefaults = true) => {
    const [configResult, menuResult, bannersResult] = await Promise.allSettled([
      api.config(),
      api.menu(),
      api.homeBanners(),
    ]);
    if (configResult.status === "fulfilled") {
      setConfig(configResult.value);
      if (applyCheckoutDefaults) {
        const deliveryOnly = configResult.value.deliveryEnabled && !configResult.value.pickupEnabled;
        const nextFulfillment = deliveryOnly ? "delivery" : "pickup";
        setFulfillment(nextFulfillment);
        setPayment(defaultPaymentMethod(configResult.value, nextFulfillment));
      }
    } else setError(errorText(configResult.reason));
    let nextCategories: MenuCategory[] = [];
    if (menuResult.status === "fulfilled") {
      nextCategories = menuResult.value.categories || [];
      setCategories(nextCategories);
    } else setError(errorText(menuResult.reason));
    if (bannersResult.status === "fulfilled") {
      setHomeBanners(bannersResult.value.banners || []);
    } else setError(errorText(bannersResult.reason));
    return nextCategories;
  }, []);

  useEffect(() => {
    let active = true;
    const refreshBanners = async () => {
      try {
        const result = await api.homeBanners();
        if (!active) return;
        setHomeBanners(result.banners || []);
      } catch (refreshError) {
        if (active) setError(errorText(refreshError));
      }
    };
    const timer = setInterval(() => void refreshBanners(), 60_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const loadAddresses = useCallback(async () => {
    const result = await api.addresses();
    const list = result.addresses || [];
    setAddresses(list);
    setCheckoutAddress((current) => {
      if (current && list.some((address) => String(address.id) === current)) return current;
      const preferred = list.find((address) => address.is_default) || list[0];
      return preferred ? String(preferred.id) : "";
    });
  }, []);

  const loadOrders = useCallback(async () => {
    const result = await api.orders();
    setOrders(result.orders || []);
  }, []);

  const loadNotifications = useCallback(async () => {
    const result = await api.notifications();
    setNotifications(result.notifications || []);
    setUnreadNotifications(result.unreadCount || 0);
  }, []);

  const loadCampaigns = useCallback(async () => {
    if (user) {
      const result = await api.customerPromotionalCampaigns();
      setCampaigns(result.campaigns || []);
      setMembership(result.membership);
    } else {
      const result = await api.promotionalCampaigns();
      setCampaigns(result.campaigns || []);
      setMembership(null);
    }
  }, [user?.id]);

  const loadProfile = useCallback(async () => {
    const profileResult = await api.profile();
    const profile = (profileResult as CustomerUser & { user?: CustomerUser }).user || profileResult;
    setUser(profile);
    setProfileForm({
      first_name: String(profile.first_name || ""),
      last_name: String(profile.last_name || ""),
      email: String(profile.email || ""),
      phone_number: String(profile.phone_number || ""),
      birth_date: String(profile.birth_date || "").slice(0, 10),
    });
    await loadAddresses();
    return profile;
  }, [loadAddresses]);

  useEffect(() => {
    setApiAuthExpiredHandler(() => {
      setUser(null);
      setAddresses([]);
      setOrders([]);
      setCampaigns([]);
      setMembership(null);
      setCampaignValidation(null);
      setNotifications([]);
      setUnreadNotifications(0);
      setAuthMode("login");
      setScreen("account");
      setError("Your session expired. Please sign in again.");
    });
    return () => setApiAuthExpiredHandler(null);
  }, [setScreen]);

  useEffect(() => {
    if (screen !== "offers") return;
    let active = true;
    loadCampaigns().catch((loadError) => {
      if (active) setError(errorText(loadError));
    });
    return () => { active = false; };
  }, [screen, loadCampaigns]);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      const menuData = await reloadMenu();
      let guestCart: Cart = {};
      let cartCanPersist = true;
      try {
        guestCart = refreshCartItems(await readCart(), menuData);
        if (active) setCart(guestCart);
      } catch (cartError) {
        cartCanPersist = false;
        if (active) {
          setCartStorageError({});
          setError(errorText(cartError));
        }
      }
      try {
        const guestWishlist = await readWishlist();
        if (active) setWishlist(new Set(guestWishlist));
      } catch {
        if (active) setWishlist(new Set());
      }
      const savedToken = await readToken();
      const savedRefreshToken = await readRefreshToken();
      setApiRefreshToken(savedRefreshToken);
      if (savedToken) {
        setApiToken(savedToken);
        try {
          const profile = await loadProfile();
          if (profile.id != null) {
            const userId = String(profile.id);
            try {
              const [guestIds, accountIds] = await Promise.all([readWishlist(), readWishlist(userId)]);
              if (active) setWishlist(new Set([...accountIds, ...guestIds]));
              await saveWishlist([...new Set([...accountIds, ...guestIds])], userId);
              await clearWishlist();
            } catch {
              if (active) setWishlist(new Set());
            }
            let accountCart: Cart = {};
            try {
              accountCart = refreshCartItems(await readCart(userId), menuData);
            } catch (cartError) {
              cartCanPersist = false;
              if (active) {
                setCartStorageError({ userId });
                setError(errorText(cartError));
              }
            }
            try {
              const remoteCart = await api.cart();
              if (remoteCart.items.length) {
                accountCart = cartFromRemote(remoteCart.items, accountCart, menuData);
              }
            } catch (cartError) {
              if (active) setError(errorText(cartError));
            }
            const mergedCart = mergeCarts(accountCart, guestCart, menuData);
            if (active) setCart(mergedCart);
            if (cartCanPersist) {
              try {
                await saveCart(mergedCart, userId);
                await api.updateCart(cartRequestItems(mergedCart));
                await clearCart();
              } catch (cartError) {
                if (active) setError(errorText(cartError));
              }
            }
          }
        } catch (loadError) {
          if (active) setError(errorText(loadError));
          if (loadError instanceof ApiError && [401, 403].includes(loadError.statusCode || 0)) {
            await clearToken();
            await clearRefreshToken();
            setApiToken(null);
            setApiRefreshToken(null);
          }
        }
      }
      if (active) {
        setCartReady(cartCanPersist);
        setWishlistReady(true);
        setTokenReady(true);
        setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadProfile, reloadMenu]);

  useEffect(() => {
    if (!wishlistReady) return;
    const userId = user?.id == null ? undefined : String(user.id);
    const timer = setTimeout(() => {
      void saveWishlist([...wishlist], userId).catch(() => {
        setError("Could not save your wishlist.");
      });
    }, 200);
    return () => clearTimeout(timer);
  }, [wishlist, wishlistReady, user?.id]);

  useEffect(() => {
    if (!cartReady) return;
    let active = true;
    const revision = ++cartRevision.current;
    const snapshot = cart;
    const userId = user?.id == null ? undefined : String(user.id);
    const timer = setTimeout(() => {
      cartSync.current = cartSync.current.then(async () => {
        if (revision !== cartRevision.current) return;
        try {
          await saveCart(snapshot, userId);
          if (userId) {
            const fulfillmentEnabled = fulfillment === "pickup"
              ? config?.pickupEnabled
              : config?.deliveryEnabled;
            await api.updateCart(cartRequestItems(snapshot), fulfillmentEnabled ? {
              fulfillmentType: fulfillment,
              ...(fulfillment === "delivery" && checkoutAddress
                ? { addressId: checkoutAddress }
                : {}),
            } : undefined);
          }
        } catch (cartError) {
          if (active && revision === cartRevision.current) setError(errorText(cartError));
        }
      });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [
    cart,
    cartReady,
    checkoutAddress,
    config?.deliveryEnabled,
    config?.pickupEnabled,
    fulfillment,
    user?.id,
  ]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    const refresh = async () => {
      try {
        await Promise.all([loadOrders(), loadNotifications()]);
        if (screen === "order" && selectedOrder) {
          const result = await api.order(selectedOrder.id);
          if (active) setSelectedOrder(result.order);
        }
      } catch (refreshError) {
        if (active) setError(errorText(refreshError));
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 30000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [user?.id, loadNotifications, loadOrders, screen, selectedOrder?.id]);

  const cartItems = Object.values(cart);
  const activeMobileTab: MobileNavId | null =
    screen === "home" || screen === "item" ? "home" :
    screen === "orders" || screen === "order" || screen === "orderConfirmed" ? "orders" :
    screen === "notifications" ? "notifications" :
    screen === "wishlist" ? "wishlist" :
    screen === "offers" ? "offers" :
    screen === "account" ? "account" :
    null;
  const itemCount = cartItems.reduce((sum, entry) => sum + entry.quantity, 0);
  const scheduledAtIso = scheduledOrder ? localScheduleToIso(scheduledAtLocal) : null;
  const checkoutCampaignSignature = JSON.stringify({
    code: campaignCodeInput.trim().toUpperCase(),
    scheduledAt: scheduledAtIso,
    fulfillmentType: fulfillment,
    addressId: fulfillment === "delivery" ? checkoutAddress : null,
    items: cartItems.map(({ item, quantity }) => ({ menuItemId: item.id, quantity })),
  });
  const appliedCampaignCode = campaignValidation?.signature === checkoutCampaignSignature
    ? campaignValidation.code
    : null;
  const checkoutWelcomeSignature = JSON.stringify({
    fulfillmentType: fulfillment,
    addressId: fulfillment === "delivery" ? checkoutAddress : null,
    scheduledAt: scheduledAtIso,
    otherCampaignCode: appliedCampaignCode,
    items: cartItems.map(({ item, quantity }) => ({ menuItemId: item.id, quantity })),
  });
  useEffect(() => {
    let active = true;
    setWelcomeOfferValidation(null);
    setWelcomeOfferError("");
    setWelcomeOfferLoading(false);
    if (
      screen !== "cart" ||
      !user ||
      fulfillment !== "delivery" ||
      !checkoutAddress ||
      !cartItems.length ||
      cartItems.some(({ item }) => !item.available)
    ) {
      return () => { active = false; };
    }
    setWelcomeOfferLoading(true);
    void api.validateWelcomeOffer({
      fulfillmentType: fulfillment,
      addressId: checkoutAddress,
      scheduledAt: scheduledOrder ? scheduledAtIso : null,
      ...(appliedCampaignCode ? { otherCampaignCode: appliedCampaignCode } : {}),
      items: cartItems.map(({ item, quantity }) => ({ menuItemId: item.id, quantity })),
    }).then((result) => {
      if (active) setWelcomeOfferValidation({ ...result, signature: checkoutWelcomeSignature });
    }).catch((validationError) => {
      if (active) setWelcomeOfferError(errorText(validationError));
    }).finally(() => {
      if (active) setWelcomeOfferLoading(false);
    });
    return () => { active = false; };
  }, [
    screen,
    user?.id,
    fulfillment,
    checkoutAddress,
    checkoutWelcomeSignature,
    scheduledOrder,
    scheduledAtIso,
    appliedCampaignCode,
  ]);
  const appliedCampaignDiscount = campaignValidation?.signature === checkoutCampaignSignature
    ? campaignValidation.discountAmount
    : 0;
  const subtotal = cartItems.reduce(
    (sum, entry) => sum + (entry.item.available ? Number(entry.item.price) * entry.quantity : 0),
    0,
  );
  const generalDiscount = subtotal * ((config?.fees?.discountPercent || 0) / 100);
  const currentWelcomeOffer = welcomeOfferValidation?.signature === checkoutWelcomeSignature &&
    welcomeOfferValidation.eligible
    ? welcomeOfferValidation
    : null;
  const welcomeSubtotalDiscount = currentWelcomeOffer?.discountTarget === "order_subtotal"
    ? currentWelcomeOffer.discountAmount
    : 0;
  const discount = welcomeSubtotalDiscount > 0
    ? appliedCampaignDiscount > 0
      ? Math.min(subtotal, appliedCampaignDiscount + welcomeSubtotalDiscount)
      : currentWelcomeOffer?.allowWithGeneralDiscount
        ? Math.min(subtotal, generalDiscount + welcomeSubtotalDiscount)
        : welcomeSubtotalDiscount
    : appliedCampaignDiscount || generalDiscount;
  const tax = (subtotal - discount) * ((config?.fees?.taxRate || 0) / 100);
  const deliveryFee = fulfillment === "delivery" ? Number(config?.fees?.deliveryCharge || 0) : 0;
  const welcomeDeliveryDiscount = currentWelcomeOffer?.discountTarget === "delivery_fee"
    ? currentWelcomeOffer.discountAmount
    : 0;
  const total = subtotal - discount + tax + deliveryFee - welcomeDeliveryDiscount;

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    const items = categories.flatMap((category) =>
      category.items
        .filter((item) => item.available)
        .filter((item) => categoryFilter === "all" || String(category.id) === categoryFilter)
        .filter((item) => matchesFoodTypeFilter(item.foodType, foodTypeFilter))
        .filter((item) => {
          const price = Number(item.price);
          if (priceFilter === "under99") return price < 99;
          if (priceFilter === "99to199") return price >= 99 && price <= 199;
          if (priceFilter === "200plus") return price > 199;
          return true;
        })
        .filter((item) => ratingFilter !== "top" || Boolean(item.recommended || item.bestseller))
        .filter((item) => {
          if (offerFilter === "offers") return Boolean(item.special || item.bestseller);
          if (offerFilter === "combo") return Boolean(item.description?.toLowerCase().includes("combo")) ||
            Boolean(item.name.toLowerCase().includes("combo"));
          return true;
        })
        .filter((item) => !query || `${item.name} ${item.variantName || ""} ${item.description || ""} ${category.name}`.toLowerCase().includes(query))
        .map((item) => ({ item, category })),
    );
    return [...items].sort((a, b) => {
      if (sortBy === "priceLow") return Number(a.item.price) - Number(b.item.price);
      if (sortBy === "priceHigh") return Number(b.item.price) - Number(a.item.price);
      if (sortBy === "name") return a.item.name.localeCompare(b.item.name);
      return Number(b.item.recommended || b.item.bestseller || b.item.special || 0) -
        Number(a.item.recommended || a.item.bestseller || a.item.special || 0);
    });
  }, [categories, categoryFilter, foodTypeFilter, search, sortBy, priceFilter, ratingFilter, offerFilter]);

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

  const copyUpiId = () =>
    run(async () => {
      const upiId = config?.upi?.id?.trim();
      if (!upiId) throw new Error("The restaurant has not configured a UPI ID.");
      await Clipboard.setStringAsync(upiId);
      setNotice("UPI ID copied.");
    });

  const addToCart = (item: MenuItem) => {
    if ((cart[String(item.id)]?.quantity || 0) >= MAX_ITEM_QUANTITY) {
      setError("You can add up to 5 of each menu item.");
      return;
    }
    setCart((current) => {
      const key = String(item.id);
      const quantity = current[key]?.quantity || 0;
      if (quantity >= MAX_ITEM_QUANTITY) return current;
      return {
        ...current,
        [key]: { item, quantity: quantity + 1 },
      };
    });
    setNotice(`${item.name} added to your bag.`);
    setError("");
  };

  const changeQuantity = (itemId: MenuItem["id"], delta: number) => {
    if (delta > 0 && (cart[String(itemId)]?.quantity || 0) >= MAX_ITEM_QUANTITY) {
      setError("You can add up to 5 of each menu item.");
      return;
    }
    setCart((current) => {
      const next = { ...current };
      const key = String(itemId);
      const quantity = (next[key]?.quantity || 0) + delta;
      if (quantity <= 0) delete next[key];
      else next[key] = { ...next[key], quantity: Math.min(MAX_ITEM_QUANTITY, quantity) };
      return next;
    });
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
              birth_date: authForm.birth_date || null,
              password: authForm.password,
            })
          : await api.login({ identifier: email, password: authForm.password });
      await saveToken(result.token);
      await saveRefreshToken(result.refreshToken);
      setApiToken(result.token);
      setApiRefreshToken(result.refreshToken);
      setCartReady(false);
      setUser(result.user);
      if (result.user.id != null) {
        try {
          const userId = String(result.user.id);
          const [guestIds, accountIds] = await Promise.all([readWishlist(), readWishlist(userId)]);
          const mergedIds = [...new Set([...accountIds, ...guestIds])];
          setWishlist(new Set(mergedIds));
          await saveWishlist(mergedIds, userId);
          await clearWishlist();
        } catch {
          setWishlist(new Set());
        }
      }
      let accountCart: Cart = {};
      if (result.user.id != null) {
        const userId = String(result.user.id);
        try {
          accountCart = refreshCartItems(await readCart(userId), categories);
          const remoteCart = await api.cart();
          if (remoteCart.items.length) {
            accountCart = cartFromRemote(remoteCart.items, accountCart, categories);
          }
        } catch (cartError) {
          setError(errorText(cartError));
        }
        const mergedCart = mergeCarts(accountCart, cart, categories);
        setCart(mergedCart);
        setCartReady(true);
        try {
          await saveCart(mergedCart, userId);
          await api.updateCart(cartRequestItems(mergedCart));
          await clearCart();
        } catch (cartError) {
          setError(errorText(cartError));
        }
      }
      setCartReady(true);
      setProfileForm({
        first_name: String(result.user.first_name || ""),
        last_name: String(result.user.last_name || ""),
        email: String(result.user.email || (authMode === "register" || email.includes("@") ? email : "")),
        phone_number: String(result.user.phone_number || phoneNumber || (authMode === "login" && !email.includes("@") ? email : "")),
        birth_date: String(result.user.birth_date || "").slice(0, 10),
      });
      await loadAddresses();
      if (returnToCheckout) {
        setScreen("cart");
        setReturnToCheckout(false);
      } else {
        setScreen("home");
      }
      setNotice(authMode === "register" ? "Your account is ready." : "Welcome back.");
    });

  const signOut = () =>
    run(async () => {
      const userId = user?.id == null ? undefined : String(user.id);
      await clearToken();
      await clearRefreshToken();
      setApiToken(null);
      setApiRefreshToken(null);
      setUser(null);
      setAuthMode("login");
      setAddresses([]);
      setOrders([]);
      setCart({});
      if (userId) await clearCart(userId);
      await saveWishlist([...wishlist], undefined);
      setWishlist(new Set(wishlist));
      setScreen("home");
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
        birth_date: profileForm.birth_date || null,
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
      address_type: "home",
      recipient_name: [user?.first_name, user?.last_name].filter(Boolean).join(" "),
      address_line_1: "",
      address_line_2: "",
      building_name: "",
      landmark: "",
      area: "",
      district: "",
      city: "",
      state: "",
      country: "India",
      postal_code: "",
      phone_number: String(user?.phone_number || ""),
      latitude: "",
      longitude: "",
      location_accuracy: "",
      location_timestamp: "",
      is_default: addresses.length === 0,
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
        address_type: addressForm.address_type,
        recipient_name: addressForm.recipient_name.trim(),
        phone_number: addressForm.phone_number.trim(),
        address_line_1: addressForm.address_line_1.trim(),
        address_line_2: addressForm.address_line_2.trim() || null,
        building_name: addressForm.building_name.trim() || null,
        landmark: addressForm.landmark.trim() || null,
        area: addressForm.area.trim() || null,
        district: addressForm.district.trim() || null,
        city: addressForm.city.trim(),
        state: addressForm.state.trim(),
        country: addressForm.country.trim() || "India",
        postal_code: addressForm.postal_code.trim(),
        latitude,
        longitude,
        location_accuracy: addressForm.location_accuracy ? Number(addressForm.location_accuracy) : null,
        location_timestamp: addressForm.location_timestamp || null,
        is_default: addressForm.is_default,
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
      address_type: (address.address_type === "work" || address.address_type === "other") ? address.address_type : "home",
      recipient_name: String(address.recipient_name || ""),
      address_line_1: String(address.address_line_1 || ""),
      address_line_2: String(address.address_line_2 || ""),
      building_name: String(address.building_name || ""),
      landmark: String(address.landmark || ""),
      area: String(address.area || ""),
      district: String(address.district || ""),
      city: String(address.city || ""),
      state: String(address.state || ""),
      country: String(address.country || "India"),
      postal_code: String(address.postal_code || ""),
      phone_number: String(address.phone_number || ""),
      latitude: String(address.latitude ?? ""),
      longitude: String(address.longitude ?? ""),
      location_accuracy: String(address.location_accuracy ?? ""),
      location_timestamp: String(address.location_timestamp ?? ""),
      is_default: address.is_default,
    });
    setShowAddressForm(true);
  };

  const deleteAddress = (address: Address) =>
    run(async () => {
      await api.deleteAddress(address.id);
      await loadAddresses();
      setNotice("Address removed.");
    });

  const markDefaultAddress = (address: Address) =>
    run(async () => {
      await api.setDefaultAddress(address.id);
      await loadAddresses();
      setNotice(`${address.label} is now your default address.`);
    });

  const captureAddressLocation = () =>
    run(async () => {
      let latitude: number;
      let longitude: number;
      let accuracy: number | undefined;
      let timestamp: string | undefined;
      if (Platform.OS === "web" && typeof navigator !== "undefined" && navigator.geolocation) {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 15000,
            maximumAge: 60000,
          });
        });
        latitude = position.coords.latitude;
        longitude = position.coords.longitude;
        accuracy = position.coords.accuracy;
        timestamp = new Date(position.timestamp).toISOString();
      } else {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== "granted") {
          throw new Error("Allow location access or enter the address manually.");
        }
        const location = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 1000,
          mayShowUserSettingsDialog: true,
        });
        latitude = location.coords.latitude;
        longitude = location.coords.longitude;
        accuracy = location.coords.accuracy ?? undefined;
        timestamp = location.timestamp ? new Date(location.timestamp).toISOString() : undefined;
      }
      const detected = await api.detectLocation({ latitude, longitude, accuracy, timestamp });
      const detectedAddress = detected.address || {};
      setAddressForm((current) => ({
        ...current,
        building_name: String(detectedAddress.buildingName || current.building_name),
        landmark: String(detectedAddress.landmark || current.landmark),
        area: String(detectedAddress.area || current.area),
        district: String(detectedAddress.district || current.district),
        city: String(detectedAddress.city || current.city),
        state: String(detectedAddress.state || current.state),
        country: String(detectedAddress.country || current.country),
        postal_code: String(detectedAddress.pincode || current.postal_code),
        address_line_1: String(detectedAddress.street || detectedAddress.formattedAddress || current.address_line_1),
        latitude: String(latitude),
        longitude: String(longitude),
        location_accuracy: accuracy == null ? "" : String(accuracy),
        location_timestamp: timestamp || new Date().toISOString(),
      }));
      setNotice("Current location detected. Review the address before saving.");
    });

  const placeOrder = () =>
    run(async () => {
      if (!user) {
        setReturnToCheckout(true);
        setAuthMode("login");
        setError("Sign in or create an account to place your order. Your bag will be saved.");
        setScreen("account");
        return;
      }
      if (!config?.orderingEnabled) throw new Error("Online ordering is currently unavailable.");
      if (!cartItems.length) throw new Error("Your bag is empty.");
      if (cartItems.some(({ item }) => !item.available)) {
        throw new Error("Remove unavailable items from your bag before checkout.");
      }
      if (cartItems.length > 50) throw new Error("An order can contain up to 50 different menu items.");
      if (scheduledOrder && (!scheduledAtIso || new Date(scheduledAtIso) <= new Date())) {
        throw new Error("Choose a future date and time for your scheduled order.");
      }
      if (campaignCodeInput.trim() && campaignValidation?.signature !== checkoutCampaignSignature) {
        throw new Error("Validate your offer code again before placing this order.");
      }
      if (fulfillment === "delivery") {
        if (welcomeOfferLoading || welcomeOfferValidation?.signature !== checkoutWelcomeSignature) {
          throw new Error("Checking first-delivery offer eligibility. Please try again shortly.");
        }
        if (welcomeOfferError) throw new Error(welcomeOfferError);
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
        deliveryInstructions: fulfillment === "delivery" ? deliveryInstructions.trim() : "",
        scheduledAt: scheduledOrder ? scheduledAtIso : null,
        campaignCode: campaignValidation?.signature === checkoutCampaignSignature
          ? campaignValidation.code
          : null,
        welcomeCampaignId: currentWelcomeOffer?.campaignId || null,
        items,
      });
      if (!checkoutAttempt.current || checkoutAttempt.current.signature !== signature) {
        checkoutAttempt.current = { signature, key: nextIdempotencyKey() };
      }
      const result = await api.createOrder({
        fulfillmentType: fulfillment,
        paymentMethod: payment,
        ...(addressId ? { addressId } : {}),
        ...(fulfillment === "delivery" && deliveryInstructions.trim()
          ? { deliveryInstructions: deliveryInstructions.trim() }
          : {}),
        ...(scheduledOrder ? { scheduledAt: scheduledAtIso } : {}),
        ...(campaignValidation?.signature === checkoutCampaignSignature
          ? { campaignCode: campaignValidation.code }
          : {}),
        ...(currentWelcomeOffer?.campaignId
          ? { welcomeCampaignId: currentWelcomeOffer.campaignId }
          : {}),
        items,
        idempotencyKey: checkoutAttempt.current.key,
      });
      setSelectedOrder(result.order);
      setCart({});
      setCampaignValidation(null);
      setWelcomeOfferValidation(null);
      checkoutAttempt.current = null;
      setScreen("orderConfirmed");
      setNotice(
        payment === "upi"
          ? "Order placed. Payment is pending until the team confirms your UPI payment."
          : "Your order has been placed.",
      );
    });

  const validateCampaignCode = () =>
    run(async () => {
      if (!user) throw new Error("Sign in to use customer offers.");
      if (!campaignCodeInput.trim()) throw new Error("Enter an offer code first.");
      if (scheduledOrder && (!scheduledAtIso || new Date(scheduledAtIso) <= new Date())) {
        throw new Error("Choose a future date and time before checking this offer.");
      }
      const result = await api.validatePromotionalCampaign({
        code: campaignCodeInput.trim(),
        scheduledAt: scheduledOrder ? scheduledAtIso : null,
        fulfillmentType: fulfillment,
        ...(fulfillment === "delivery" && checkoutAddress ? { addressId: checkoutAddress } : {}),
        items: cartItems.map(({ item, quantity }) => ({ menuItemId: item.id, quantity })),
      });
      if (!result.eligible) throw new Error(result.reason || "This offer does not apply to your order.");
      setCampaignValidation({
        signature: checkoutCampaignSignature,
        code: result.code,
        discountAmount: result.discountAmount,
      });
      setNotice(`Offer applied. You save ${money(result.discountAmount)}.`);
    });

  const openCheckout = () => {
    if (!user) {
      setAuthMode("login");
      setError("Sign in or create an account to place your order. Your bag will be saved.");
      setScreen("account");
      return;
    }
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

  const refreshCurrentData = useCallback(async () => {
    if (refreshInProgress.current) return;
    refreshInProgress.current = true;
    setRefreshing(true);
    setError("");
    try {
      const tasks: Promise<unknown>[] = [reloadMenu(false)];
      if (user) {
        tasks.push(loadOrders(), loadNotifications());
        if (screen === "account") tasks.push(loadAddresses());
      }
      if (screen === "order" && selectedOrder) {
        tasks.push(refreshOrder(selectedOrder.id));
      }
      const results = await Promise.allSettled(tasks);
      const failedTask = results.find((result) => result.status === "rejected");
      if (failedTask?.status === "rejected") setError(errorText(failedTask.reason));
    } finally {
      refreshInProgress.current = false;
      setRefreshing(false);
    }
  }, [reloadMenu, user, screen, selectedOrder?.id, loadOrders, loadNotifications, loadAddresses]);

  const finishWebPull = (allowRefresh = true) => {
    const shouldRefresh = allowRefresh && webPullDistanceRef.current >= 64;
    webPullStartY.current = null;
    webPullStartX.current = null;
    webPullDistanceRef.current = 0;
    setWebPullDistance(0);
    if (shouldRefresh) void refreshCurrentData();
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

  const navigateSection = (id: string) => {
    setError("");
    if (id === "orders") {
      if (!user) {
        setScreen("orders");
        return;
      }
      void fetchOrders();
      return;
    }
    if (id === "notifications") {
      if (!user) {
        setScreen("notifications");
        return;
      }
      void run(async () => {
        await loadNotifications();
        setScreen("notifications");
      });
      return;
    }
    if (id === "offers") {
      void run(async () => {
        await loadCampaigns();
        setScreen("offers");
      });
      return;
    }
    setScreen(id as Screen);
  };

  const markNotificationRead = (notification: CustomerNotification) =>
    run(async () => {
      if (!notification.is_read) await api.markNotificationRead(notification.id);
      await loadNotifications();
      const linkedOrderId = notification.data?.order_id ?? notification.data?.orderId;
      if (linkedOrderId != null) {
        const result = await api.order(String(linkedOrderId));
        setSelectedOrder(result.order);
        setScreen("order");
      }
    });

  const reorderOrder = (order: CustomerOrder) => {
    const catalog = menuItemsById(categories);
    const unavailable: string[] = [];
    const additions: Cart = {};
    for (const line of order.items || []) {
      const item = line.menuItemId == null ? undefined : catalog.get(String(line.menuItemId));
      if (!item?.available) {
        unavailable.push(line.name || "A previous menu item");
        continue;
      }
      const id = String(item.id);
      additions[id] = {
        item,
        quantity: Math.min(MAX_ITEM_QUANTITY, (additions[id]?.quantity || 0) + Number(line.quantity)),
      };
    }
    setCart(mergeCarts(cart, additions, categories));
    setScreen("cart");
    if (unavailable.length) {
      setError(`Some previous items are no longer available and were skipped: ${unavailable.join(", ")}.`);
    } else {
      setNotice("Previous order items have been added to your bag.");
    }
  };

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

  const collectCampaign = (campaign: PromotionalCampaign) =>
    run(async () => {
      if (!user) {
        setAuthMode("login");
        setScreen("account");
        throw new Error("Sign in to collect this offer.");
      }
      await api.collectPromotionalCampaign(campaign.id);
      await loadCampaigns();
      setNotice(`${campaign.code} has been added to your coupons.`);
    });

  const renderOffers = () => {
    const now = Date.now();
    const upcoming = campaigns.filter((campaign) =>
      campaign.status === "scheduled" || new Date(campaign.starts_at).getTime() > now);
    const active = campaigns.filter((campaign) =>
      campaign.status === "active" && new Date(campaign.starts_at).getTime() <= now);
    const paused = campaigns.filter((campaign) => campaign.status === "paused");
    const sections = [
      { title: "Available now", items: active },
      { title: "Coming soon", items: upcoming },
      { title: "Temporarily unavailable", items: paused },
    ].filter((section) => section.items.length);
    return (
      <View style={styles.contentPanel}>
        <SectionTitle
          title="Offers & rewards"
          subtitle="Personalised offers, weekly specials and pre-order rewards, all verified at checkout."
        />
        {membership ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Your monthly progress</Text>
            {membership.tier ? <Text style={styles.productName}>{membership.tier} member</Text> : null}
            <Text style={styles.stateText}>
              {membership.qualifyingOrders} completed orders · {money(membership.qualifyingSpend)} qualifying spend
            </Text>
          </View>
        ) : null}
        {!sections.length ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No offers available right now</Text>
            <Text style={styles.stateText}>Check back soon for new Surya Food Hub offers.</Text>
          </View>
        ) : sections.map((section) => (
          <View key={section.title} style={styles.card}>
            <Text style={styles.cardTitle}>{section.title}</Text>
            {section.items.map((campaign) => {
              const config = campaign.configuration;
              const automaticWelcome = config.automaticApplication === true;
              const discountLabel = config.discountTarget === "delivery_fee"
                ? `Free delivery up to ${money(Number(config.maximumDiscount || config.discountValue || 0))}`
                : config.discountType === "fixed"
                ? `${money(Number(config.discountValue || 0))} off`
                : `${Number(config.discountValue || 0)}% off`;
              const expiry = new Date(campaign.ends_at).toLocaleString();
              return (
                <View key={campaign.id} style={[styles.cartLine, styles.borderTop]}>
                  <View style={styles.cartItemCopy}>
                    <Text style={styles.productName}>{campaign.name}</Text>
                    <Text style={styles.productDescription}>{campaign.description || discountLabel}</Text>
                    <Text style={styles.productDescription}>
                      {automaticWelcome ? `Automatic welcome offer · ${discountLabel} · expires ${expiry}` : `${campaign.code} · ${discountLabel} · expires ${expiry}`}
                    </Text>
                    {automaticWelcome && !user ? (
                      <Text style={styles.productDescription}>Sign in and verify your account to check eligibility.</Text>
                    ) : null}
                    {campaign.pause_reason ? (
                      <Text style={styles.unavailableLabel}>Paused: {campaign.pause_reason}</Text>
                    ) : null}
                    {config.minimumOrderAmount ? (
                      <Text style={styles.productDescription}>Minimum order {money(config.minimumOrderAmount)}</Text>
                    ) : null}
                    {config.menuItemIds?.length || config.categoryIds?.length ? (
                      <Text style={styles.productDescription}>Applies to selected menu items or categories.</Text>
                    ) : null}
                    {campaign.campaign_type === "preorder" ? (
                      <Text style={styles.productDescription}>
                        Pre-order only · book {config.minAdvanceBookingHours || 0}+ hours ahead
                      </Text>
                    ) : null}
                    {campaign.status === "scheduled" ? (
                      <Text style={styles.inlineLink}>Starts {new Date(campaign.starts_at).toLocaleString()}</Text>
                    ) : null}
                  </View>
                  {campaign.status === "active" ? (
                    automaticWelcome ? (
                      <Button label="Order now" compact onPress={() => setScreen(itemCount ? "cart" : "home")} />
                    ) : (campaign.is_collected || campaign.isCollected) ? (
                      <Text style={styles.inlineLink}>Collected</Text>
                    ) : (
                      <Button
                        label={busy ? "Please wait…" : user ? "Collect" : "Sign in to collect"}
                        compact
                        disabled={busy}
                        onPress={() => void collectCampaign(campaign)}
                      />
                    )
                  ) : null}
                </View>
              );
            })}
          </View>
        ))}
        <Button label="Browse menu" kind="secondary" onPress={() => setScreen("home")} />
      </View>
    );
  };

  const renderHeader = () => (
    <View style={styles.header}>
      <View style={[styles.headerInner, compact && styles.headerCompact, narrow && styles.headerNarrow]}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setScreen("home");
            setError("");
          }}
          style={styles.brand}
        >
          <Image source={LOCAL_LOGO} style={[styles.logo, narrow && styles.logoNarrow]} resizeMode="contain" />
          <View>
            <Text style={[styles.brandName, narrow && styles.brandNameNarrow]}>{config?.brandName || "Surya Food Hub"}</Text>
            {!compact ? <Text style={styles.brandTag}>Fresh, hearty, made with love</Text> : null}
          </View>
        </Pressable>
        {compact ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Cart${itemCount ? `, ${itemCount} items` : ""}`}
            onPress={() => setScreen("cart")}
            style={styles.cartButton}
          >
            <Text style={styles.cartIcon}>🛒</Text>
            {itemCount ? <Text style={styles.cartCount}>{itemCount}</Text> : null}
          </Pressable>
        ) : <View style={styles.navigation}>
          {[
            ["home", "Menu"],
            ["offers", "Offers & rewards"],
            ["orders", "My orders"],
            ["notifications", "Notifications"],
            ["wishlist", "Wishlist"],
            ["account", user ? "My account" : "Sign in"],
          ].map(([id, label]) => (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityLabel={id === "notifications" ? `Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ""}` : undefined}
              onPress={() => navigateSection(id)}
              style={[styles.navLink, id === "notifications" && styles.notificationNavLink, screen === id && styles.navLinkActive]}
            >
              {id === "notifications" ? (
                <View style={styles.notificationIconWrap}>
                  <SvgXml xml={BELL_SVG} width={18} height={18} color={screen === id ? COLORS.green : COLORS.muted} />
                  {unreadNotifications ? (
                    <Text style={styles.notificationBadge}>
                      {unreadNotifications > 99 ? "99+" : unreadNotifications}
                    </Text>
                  ) : null}
                </View>
              ) : (
                <Text style={[styles.navText, screen === id && styles.navTextActive]}>{label}</Text>
              )}
            </Pressable>
          ))}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Cart${itemCount ? `, ${itemCount} items` : ""}`}
            onPress={() => setScreen("cart")}
            style={styles.cartButton}
          >
            <Text style={styles.cartIcon}>🛒</Text>
            {itemCount ? <Text style={styles.cartCount}>{itemCount}</Text> : null}
          </Pressable>
        </View>}
      </View>
    </View>
  );

  const renderMobileNavigation = () => compact && user ? (
    <View style={styles.mobileNavigation}>
      {[
        { id: "home" as const, label: "Menu", icon: MENU_SVG },
        { id: "offers" as const, label: "Offers", icon: OFFERS_SVG },
        { id: "orders" as const, label: "Orders", icon: ORDERS_SVG },
        { id: "notifications" as const, label: "Notifications", icon: BELL_SVG },
        { id: "wishlist" as const, label: "Wishlist", icon: HEART_SVG },
        { id: "account" as const, label: user ? "Account" : "Sign in", icon: ACCOUNT_SVG },
      ].map((item) => (
        <MobileNavButton
          key={item.id}
          id={item.id}
          label={item.label}
          icon={item.icon}
          active={activeMobileTab === item.id}
          unreadCount={item.id === "notifications" ? unreadNotifications : 0}
          onPress={() => navigateSection(item.id)}
        />
      ))}
    </View>
  ) : null;

  const renderFooter = () => (
    <View style={styles.footer}>
      <Text style={styles.footerBrand}>Surya Food Hub</Text>
      <Text style={styles.footerText}>Good food brings us together.</Text>
    </View>
  );

  const renderOrderConfirmation = () => (
    <View style={styles.orderConfirmation}>
      <View style={styles.confirmationCheckRing}>
        <View style={styles.confirmationCheck}>
          <Text style={styles.confirmationCheckText}>✓</Text>
        </View>
      </View>
      <Text style={styles.confirmationEyebrow}>THANK YOU</Text>
      <Text style={styles.confirmationTitle}>Order Confirmed!</Text>
      <Text style={styles.confirmationSubtitle}>Your delicious meal is now being prepared.</Text>
      {selectedOrder ? (
        <View style={styles.confirmationOrderId}>
          <Text style={styles.confirmationOrderLabel}>ORDER NUMBER</Text>
          <Text style={styles.confirmationOrderNumber}>#{selectedOrder.orderNumber || orderId(selectedOrder)}</Text>
        </View>
      ) : null}
      <View style={styles.confirmationActions}>
        <Button label="Track your order" onPress={() => setScreen("order")} />
        <Button label="Back to home" kind="secondary" onPress={() => setScreen("home")} />
      </View>
    </View>
  );

  const renderMenu = () => (
    <>
      <HomeBannerCarousel
        banners={homeBanners}
        compact={compact}
        narrow={narrow}
        medium={medium}
        windowWidth={width}
        onExploreMenu={() => { setCategoryFilter("all"); setFoodTypeFilter("all"); }}
      />
        <View style={styles.premiumOffers}>
          {[
            ["◉", "Combo Offers", "Save more"],
            ["%", "Offers", "Today’s deals"],
            ["✦", "Party Mode", "Feeds a crowd"],
            ["₹", "Under 99", "Great value"],
            ["★", "Ratings", "Loved by all"],
          ].map(([icon, title, subtitle]) => (
            <Pressable
              key={title}
              accessibilityRole="button"
              onPress={() => {
                setCategoryFilter("all");
                setFoodTypeFilter("all");
                if (title === "Offers") setScreen("offers");
                if (title === "Under 99") setSortBy("priceLow");
                else if (title !== "Offers") setSortBy("recommended");
              }}
              style={styles.premiumOfferItem}
            >
              <View style={styles.premiumOfferIcon}><Text style={styles.premiumOfferIconText}>{icon}</Text></View>
              <Text numberOfLines={1} style={styles.premiumOfferTitle}>{title}</Text>
              <Text numberOfLines={1} style={styles.premiumOfferSubtitle}>{subtitle}</Text>
            </Pressable>
          ))}
        </View>

        {user && notifications.length ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => navigateSection("notifications")}
            style={styles.homeNotificationCard}
          >
            <View style={styles.homeNotificationIcon}><Text style={styles.homeNotificationIconText}>♢</Text></View>
            <View style={styles.homeNotificationCopy}>
              <Text style={styles.homeNotificationTitle}>
                {notifications[0].title}
              </Text>
              <Text numberOfLines={1} style={styles.homeNotificationBody}>{notifications[0].body}</Text>
            </View>
            {unreadNotifications ? <View style={styles.homeNotificationBadge}><Text style={styles.homeNotificationBadgeText}>{unreadNotifications > 99 ? "99+" : unreadNotifications}</Text></View> : null}
            <Text style={styles.homeNotificationArrow}>›</Text>
          </Pressable>
        ) : null}

      <View style={styles.menuArea}>
        <View style={[styles.menuHeadingRow, compact && styles.menuHeadingRowCompact]}>
          <SectionTitle title="Our menu" subtitle="A few favourites, prepared fresh for you." />
          {config?.orderingEnabled === false ? (
            <Text style={styles.closedBadge}>Ordering unavailable</Text>
          ) : null}
        </View>
        {categories.length ? (
          <View style={styles.categorySection}>
            <Text style={styles.categorySectionTitle}>Shop by category</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryCardRow}>
              {categories.map((category) => (
                <Pressable
                  key={`category-card-${String(category.id)}`}
                  accessibilityRole="button"
                  onPress={() => setCategoryFilter(String(category.id))}
                  style={[styles.categoryCard, categoryFilter === String(category.id) && styles.categoryCardSelected]}
                >
                  {category.items.find((item) => item.imageUrl)?.imageUrl ? (
                    <Image
                      source={{ uri: category.items.find((item) => item.imageUrl)?.imageUrl as string }}
                      style={styles.categoryCardImage}
                      resizeMode="cover"
                    />
                  ) : (
                    <View style={styles.categoryCardImagePlaceholder}><Text style={styles.categoryCardPlaceholderText}>✦</Text></View>
                  )}
                  <Text numberOfLines={1} style={styles.categoryCardName}>{category.name}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        ) : null}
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
        <View style={styles.menuToolbar}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setFilterSheetVisible(true)}
            style={styles.menuToolbarButton}
          >
            <Text style={styles.menuToolbarIcon}>≡</Text>
            <Text style={styles.menuToolbarText}>
              Filter: {foodTypeFilter === "all" ? "All" : foodTypeFilter === "veg" ? "Veg" : "Non-Veg"}
            </Text>
          </Pressable>
          <View style={styles.sortControl}>
            <Text style={styles.sortLabel}>Sort by:</Text>
            {([["recommended", "Recommended"]] as const).map(([value, label]) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: sortBy === value }}
                onPress={() => setSortBy(value)}
                style={[styles.sortOption, sortBy === value && styles.sortOptionActive]}
              >
                <Text style={[styles.sortOptionText, sortBy === value && styles.sortOptionTextActive]}>{label}</Text>
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                sortBy === "priceLow"
                  ? "Price sorted low to high"
                  : sortBy === "priceHigh"
                    ? "Price sorted high to low"
                    : "Sort by price, low to high"
              }
              accessibilityHint="Activate to toggle price order."
              accessibilityState={{ selected: sortBy === "priceLow" || sortBy === "priceHigh" }}
              onPress={() => setSortBy((current) => current === "priceLow" ? "priceHigh" : "priceLow")}
              style={[styles.sortPriceButton, (sortBy === "priceLow" || sortBy === "priceHigh") && styles.sortPriceButtonActive]}
            >
              <SvgXml
                xml={
                  sortBy === "priceLow"
                    ? PRICE_SORT_ASC_SVG
                    : sortBy === "priceHigh"
                      ? PRICE_SORT_DESC_SVG
                      : PRICE_SORT_NEUTRAL_SVG
                }
                width={19}
                height={19}
                color={sortBy === "priceLow" || sortBy === "priceHigh" ? COLORS.green : COLORS.muted}
              />
            </Pressable>
            {([["name", "A–Z"]] as const).map(([value, label]) => (
              <Pressable
                key={value}
                accessibilityRole="button"
                accessibilityState={{ selected: sortBy === value }}
                onPress={() => setSortBy(value)}
                style={[styles.sortOption, sortBy === value && styles.sortOptionActive]}
              >
                <Text style={[styles.sortOptionText, sortBy === value && styles.sortOptionTextActive]}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <Text style={styles.filterHeading}>Food type</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.foodTypeFilterRow}>
          {([
            ["all", "All"],
            ["veg", "Veg"],
            ["nonVeg", "Non-Veg"],
          ] as const).map(([filter, label]) => (
            <Pressable
              key={filter}
              accessibilityRole="button"
              accessibilityLabel={`Show ${filter === "all" ? "all" : label} dishes`}
              accessibilityState={{ selected: foodTypeFilter === filter }}
              onPress={() => setFoodTypeFilter(filter)}
              style={[styles.foodTypeFilterPill, foodTypeFilter === filter && styles.foodTypeFilterPillSelected]}
            >
              <Text style={[styles.foodTypeFilterText, foodTypeFilter === filter && styles.foodTypeFilterTextSelected]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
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
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={wishlist.has(String(item.id)) ? `Remove ${item.name} from wishlist` : `Add ${item.name} to wishlist`}
                    onPress={() => setWishlist((current) => {
                      const next = new Set(current);
                      if (next.has(String(item.id))) next.delete(String(item.id));
                      else next.add(String(item.id));
                      return next;
                    })}
                    style={styles.wishlistButton}
                  >
                    <SvgXml
                      xml={HEART_SVG}
                      width={20}
                      height={20}
                      color={wishlist.has(String(item.id)) ? "#c84a3a" : "#718078"}
                    />
                  </Pressable>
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
                  {item.bestseller || item.recommended || item.special ? (
                    <View style={styles.productBadges}>
                      {item.special ? <Text style={styles.productBadge}>Today’s special</Text> : null}
                      {item.bestseller ? <Text style={styles.productBadge}>Bestseller</Text> : null}
                      {item.recommended ? <Text style={styles.productBadge}>Recommended</Text> : null}
                    </View>
                  ) : null}
                </View>
                <View style={styles.productInfo}>
                  <Text style={styles.productCategory}>{category.name}</Text>
                  <Pressable accessibilityRole="button" onPress={() => { setSelectedMenuItem(item); setScreen("item"); }}>
                    <Text style={styles.productName}>{item.name}</Text>
                  </Pressable>
                  {item.variantName ? <Text style={styles.productDescription}>Option · {item.variantName}</Text> : null}
                  {item.description ? <Text numberOfLines={2} style={styles.productDescription}>{item.description}</Text> : <Text numberOfLines={2} style={styles.productDescription}>Made fresh and served with care.</Text>}
                  <Pressable accessibilityRole="button" onPress={() => { setSelectedMenuItem(item); setScreen("item"); }}>
                    <Text style={styles.inlineLink}>View details</Text>
                  </Pressable>
                  <View style={styles.productBottom}>
                    <Text style={styles.productPrice}>{money(item.price)}</Text>
                    <Button
                      label={(cart[String(item.id)]?.quantity || 0) >= MAX_ITEM_QUANTITY
                        ? "Limit reached · 5"
                        : cart[String(item.id)] ? `Add more · ${cart[String(item.id)].quantity}` : "Add"}
                      onPress={() => addToCart(item)}
                      disabled={(cart[String(item.id)]?.quantity || 0) >= MAX_ITEM_QUANTITY}
                      compact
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
            <Text style={styles.stateText}>Try another search, category, or food type.</Text>
          </View>
        )}
      </View>
    </>
  );

  const renderItemDetails = () => {
    if (!selectedMenuItem) {
      return <View style={styles.contentPanel}><Text style={styles.emptyTitle}>This menu item is no longer available.</Text><Button label="Back to menu" onPress={() => setScreen("home")} /></View>;
    }
    const category = categories.find((entry) => String(entry.id) === String(selectedMenuItem.categoryId));
    const related = category?.items.filter((item) =>
      item.available && String(item.id) !== String(selectedMenuItem.id),
    ).slice(0, 4) || [];
    return (
      <View style={styles.contentPanel}>
        <Pressable onPress={() => setScreen("home")} style={styles.backLink}><Text style={styles.backLinkText}>‹  Back to menu</Text></Pressable>
        <View style={[styles.itemDetailCard, wide && styles.itemDetailCardWide]}>
          {selectedMenuItem.imageUrl ? (
            <Image source={{ uri: selectedMenuItem.imageUrl }} style={[styles.itemDetailImage, wide && styles.itemDetailImageWide]} resizeMode="cover" />
          ) : (
            <View style={[styles.foodPlaceholder, styles.itemDetailImage, wide && styles.itemDetailImageWide]}><Text style={styles.foodEmoji}>✦</Text><Text style={styles.foodPlaceholderText}>Freshly made</Text></View>
          )}
          <View style={styles.itemDetailCopy}>
            <Text style={styles.productCategory}>{category?.name || "Surya Food Hub menu"}</Text>
            <Text style={styles.itemDetailTitle}>{selectedMenuItem.name}</Text>
            {selectedMenuItem.variantName ? <Text style={styles.productDescription}>Option · {selectedMenuItem.variantName}</Text> : null}
            {selectedMenuItem.foodType ? <Text style={styles.statusDescription}>{titleCase(selectedMenuItem.foodType)} choice</Text> : null}
            <Text style={styles.itemDetailDescription}>{selectedMenuItem.description || "Freshly prepared with care by Surya Food Hub."}</Text>
            <Text style={styles.itemDetailPrice}>{money(selectedMenuItem.price)}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={wishlist.has(String(selectedMenuItem.id)) ? "Remove from wishlist" : "Add to wishlist"}
              onPress={() => setWishlist((current) => {
                const next = new Set(current);
                if (next.has(String(selectedMenuItem.id))) next.delete(String(selectedMenuItem.id));
                else next.add(String(selectedMenuItem.id));
                return next;
              })}
              style={styles.itemWishlistButton}
            >
              <Text style={[styles.itemWishlistText, wishlist.has(String(selectedMenuItem.id)) && styles.itemWishlistTextSelected]}>
                {wishlist.has(String(selectedMenuItem.id)) ? "♥ Saved to wishlist" : "♡ Save to wishlist"}
              </Text>
            </Pressable>
            <Button
              label={(cart[String(selectedMenuItem.id)]?.quantity || 0) >= MAX_ITEM_QUANTITY
                ? "Limit reached · 5"
                : `Add to bag · ${money(selectedMenuItem.price)}`}
              onPress={() => addToCart(selectedMenuItem)}
              disabled={(cart[String(selectedMenuItem.id)]?.quantity || 0) >= MAX_ITEM_QUANTITY}
            />
          </View>
        </View>
        {related.length ? (
          <View style={styles.relatedItems}>
            <SectionTitle title="More from this category" />
            {related.map((item) => (
              <Pressable key={String(item.id)} onPress={() => { setSelectedMenuItem(item); setScreen("item"); }} style={styles.relatedItem}>
                <Text style={styles.productName}>{item.name}{item.variantName ? ` · ${item.variantName}` : ""}</Text>
                <Text style={styles.productPrice}>{money(item.price)}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    );
  };

  const renderFilterSheet = () => (
    <Modal
      visible={filterSheetVisible}
      transparent
      animationType="slide"
      onRequestClose={() => setFilterSheetVisible(false)}
    >
      <View style={styles.filterModalBackdrop}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close filters"
          onPress={() => setFilterSheetVisible(false)}
          style={styles.filterModalDismiss}
        />
        <View style={[styles.filterSheet, compact && styles.filterSheetCompact]}>
          <View style={styles.filterSheetHandle} />
          <View style={styles.filterSheetHeader}>
            <Text style={styles.filterSheetTitle}>Filters & Sort</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setFilterSheetVisible(false)}
              style={styles.filterSheetClose}
            >
              <Text style={styles.filterSheetCloseText}>×</Text>
            </Pressable>
          </View>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.filterSheetContent}
          >
            <Text style={styles.filterSectionTitle}>Sort by</Text>
            <View style={styles.filterOptionRow}>
              {([
                ["recommended", "Recommended"],
                ["priceLow", "Price: Low to High"],
                ["priceHigh", "Price: High to Low"],
                ["name", "Name: A to Z"],
              ] as const).map(([value, label]) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  onPress={() => setSortBy(value)}
                  style={[styles.filterOption, sortBy === value && styles.filterOptionSelected]}
                >
                  <Text style={[styles.filterOptionText, sortBy === value && styles.filterOptionTextSelected]}>{label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.filterSectionTitle}>Food type</Text>
            <View style={styles.filterOptionRow}>
              {([
                ["all", "All"],
                ["veg", "Veg"],
                ["nonVeg", "Non-Veg"],
              ] as const).map(([value, label]) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  onPress={() => setFoodTypeFilter(value)}
                  style={[styles.filterOption, foodTypeFilter === value && styles.filterOptionSelected]}
                >
                  <Text style={[styles.filterOptionText, foodTypeFilter === value && styles.filterOptionTextSelected]}>{label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.filterSectionTitle}>Cuisine / Category</Text>
            <View style={styles.filterOptionRow}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setCategoryFilter("all")}
                style={[styles.filterOption, categoryFilter === "all" && styles.filterOptionSelected]}
              >
                <Text style={[styles.filterOptionText, categoryFilter === "all" && styles.filterOptionTextSelected]}>All categories</Text>
              </Pressable>
              {categories.map((category) => (
                <Pressable
                  key={`filter-category-${String(category.id)}`}
                  accessibilityRole="button"
                  onPress={() => setCategoryFilter(String(category.id))}
                  style={[styles.filterOption, categoryFilter === String(category.id) && styles.filterOptionSelected]}
                >
                  <Text style={[styles.filterOptionText, categoryFilter === String(category.id) && styles.filterOptionTextSelected]}>
                    {category.name}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.filterSectionTitle}>Price range</Text>
            <View style={styles.filterOptionRow}>
              {([
                ["all", "All prices"],
                ["under99", "Under ₹99"],
                ["99to199", "₹99–₹199"],
                ["200plus", "₹200+"],
              ] as const).map(([value, label]) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  onPress={() => setPriceFilter(value)}
                  style={[styles.filterOption, priceFilter === value && styles.filterOptionSelected]}
                >
                  <Text style={[styles.filterOptionText, priceFilter === value && styles.filterOptionTextSelected]}>{label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.filterSectionTitle}>Ratings</Text>
            <View style={styles.filterOptionRow}>
              {([
                ["all", "All ratings"],
                ["top", "★ Top rated"],
              ] as const).map(([value, label]) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  onPress={() => setRatingFilter(value)}
                  style={[styles.filterOption, ratingFilter === value && styles.filterOptionSelected]}
                >
                  <Text style={[styles.filterOptionText, ratingFilter === value && styles.filterOptionTextSelected]}>{label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.filterSectionTitle}>Offers</Text>
            <View style={styles.filterOptionRow}>
              {([
                ["all", "All items"],
                ["offers", "Special offers"],
                ["combo", "Combo offers"],
              ] as const).map(([value, label]) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  onPress={() => setOfferFilter(value)}
                  style={[styles.filterOption, offerFilter === value && styles.filterOptionSelected]}
                >
                  <Text style={[styles.filterOptionText, offerFilter === value && styles.filterOptionTextSelected]}>{label}</Text>
                </Pressable>
              ))}
            </View>
          </ScrollView>
          <View style={styles.filterSheetActions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSortBy("recommended");
                setFoodTypeFilter("all");
                setCategoryFilter("all");
                setPriceFilter("all");
                setRatingFilter("all");
                setOfferFilter("all");
              }}
              style={styles.filterClearButton}
            >
              <Text style={styles.filterClearText}>Clear all</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => setFilterSheetVisible(false)}
              style={styles.filterApplyButton}
            >
              <Text style={styles.filterApplyText}>Show {filteredItems.length} items</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );

  const renderCart = () => (
    <View style={styles.contentPanel}>
      <SectionTitle title="Your bag" subtitle="A lovely meal is just a few steps away." />
      {cartStorageError ? (
        <View style={styles.cartRecovery}>
          <Text style={styles.stateText}>A saved bag could not be read. Clear that damaged saved data to continue saving changes.</Text>
          <Button label={busy ? "Clearing…" : "Clear unreadable saved bag"} kind="secondary" onPress={() => run(async () => {
            await clearCart(cartStorageError.userId);
            setCartStorageError(null);
            setCartReady(true);
            setNotice("Saved bag data cleared. Your current bag is ready to use.");
          })} disabled={busy} compact />
        </View>
      ) : null}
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
              <View style={styles.subheadingRow}>
                <Text style={styles.cardTitle}>Items in your bag</Text>
                {confirmClearCart ? (
                  <View style={styles.inlineActions}>
                    <Pressable onPress={() => { setCart({}); setConfirmClearCart(false); }}><Text style={styles.deleteLink}>Confirm clear</Text></Pressable>
                    <Pressable onPress={() => setConfirmClearCart(false)}><Text style={styles.inlineLink}>Keep items</Text></Pressable>
                  </View>
                ) : <Pressable onPress={() => setConfirmClearCart(true)}><Text style={styles.deleteLink}>Clear bag</Text></Pressable>}
              </View>
              <Text style={styles.quantityLimitHint}>Maximum 5 of each menu item.</Text>
              {cartItems.map(({ item, quantity }, index) => (
                <View key={String(item.id)} style={[styles.cartLine, compact && styles.cartLineCompact, index > 0 && styles.borderTop]}>
                  {item.imageUrl ? <Image source={{ uri: item.imageUrl }} style={styles.cartThumb} resizeMode="cover" /> : <View style={styles.cartThumb}><Text style={styles.cartThumbIcon}>✦</Text></View>}
                  <View style={[styles.cartItemCopy, compact && styles.cartItemCopyCompact]}>
                    <Text style={styles.productName}>{item.name}</Text>
                    {item.variantName ? <Text style={styles.productDescription}>Option · {item.variantName}</Text> : null}
                    <Text style={styles.productDescription}>{money(item.price)} each</Text>
                    {!item.available ? <Text style={styles.unavailableLabel}>Currently unavailable · remove to continue</Text> : null}
                  </View>
                  <View style={styles.quantityStepper}>
                    <Pressable accessibilityLabel="Remove one" onPress={() => changeQuantity(item.id, -1)} style={styles.quantityButton}><Text style={styles.quantityText}>−</Text></Pressable>
                    <Text style={styles.quantityNumber}>{quantity}</Text>
                    <Pressable
                      accessibilityLabel="Add one, maximum 5 per item"
                      accessibilityState={{ disabled: quantity >= MAX_ITEM_QUANTITY }}
                      disabled={quantity >= MAX_ITEM_QUANTITY}
                      onPress={() => changeQuantity(item.id, 1)}
                      style={[styles.quantityButton, quantity >= MAX_ITEM_QUANTITY && styles.disabled]}
                    ><Text style={styles.quantityText}>+</Text></Pressable>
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
                  )) : user ? <Text style={styles.stateText}>Save an address in your account before choosing delivery.</Text> : (
                    <View style={styles.guestCheckoutPrompt}>
                      <Text style={styles.stateText}>Sign in or create an account to save an address and continue with delivery. Your bag will be kept.</Text>
                      <View style={styles.inlineActions}>
                        <Button label="Sign in" compact onPress={openCheckout} />
                        <Button label="Create account" kind="secondary" compact onPress={() => { setReturnToCheckout(true); setAuthMode("register"); setScreen("account"); }} />
                      </View>
                    </View>
                  )}
                </View>
              ) : null}
              {fulfillment === "delivery" && user ? (
                <Field
                  label="Delivery instructions (optional)"
                  value={deliveryInstructions}
                  onChangeText={setDeliveryInstructions}
                  multiline
                  maxLength={500}
                  placeholder="Gate code, landmark, or where to leave the order"
                />
              ) : null}
              <View style={styles.preorderPanel}>
                <Text style={styles.cardTitle}>Order timing</Text>
                <View style={styles.choiceRow}>
                  <Choice
                    label="Order now"
                    detail="Prepare as soon as possible"
                    selected={!scheduledOrder}
                    onPress={() => {
                      setScheduledOrder(false);
                      setScheduledAtLocal("");
                    }}
                  />
                  <Choice
                    label="Schedule ahead"
                    detail="Choose a future date and time"
                    selected={scheduledOrder}
                    onPress={() => setScheduledOrder(true)}
                  />
                </View>
                {scheduledOrder ? (
                  <>
                    <Field
                      label="Scheduled date and time"
                      value={scheduledAtLocal}
                      onChangeText={setScheduledAtLocal}
                      placeholder="YYYY-MM-DDTHH:mm (your local time)"
                    />
                    <Text style={styles.choiceDetail}>
                      Book your order in advance and enjoy exclusive Surya Food Hub pre-order offers!
                    </Text>
                  </>
                ) : null}
              </View>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>First-order welcome offer</Text>
                {!user ? (
                  <Text style={styles.choiceDetail}>Sign in and verify your account to check new-customer eligibility.</Text>
                ) : fulfillment !== "delivery" ? (
                  <Text style={styles.choiceDetail}>First-delivery offers apply only to delivery orders.</Text>
                ) : welcomeOfferLoading ? (
                  <Text style={styles.choiceDetail}>Checking your first-delivery eligibility…</Text>
                ) : welcomeOfferError ? (
                  <Text style={styles.unavailableLabel}>{welcomeOfferError}</Text>
                ) : welcomeOfferValidation?.signature === checkoutWelcomeSignature && welcomeOfferValidation.eligible ? (
                  <>
                    <Text style={styles.productName}>{welcomeOfferValidation.name || "First Delivery Free"}</Text>
                    <Text style={styles.choiceDetail}>
                      {welcomeOfferValidation.message || "Welcome to Surya Food Hub! Enjoy FREE DELIVERY on your first eligible order."}
                    </Text>
                    <Text style={styles.inlineLink}>Automatically applied · save {money(welcomeOfferValidation.discountAmount)}</Text>
                  </>
                ) : welcomeOfferValidation?.signature === checkoutWelcomeSignature ? (
                  <Text style={styles.choiceDetail}>{welcomeOfferValidation.reason || "No first-order offer currently applies to this checkout."}</Text>
                ) : (
                  <Text style={styles.choiceDetail}>Choose a delivery address and add available items to check your offer.</Text>
                )}
              </View>
              <View style={styles.couponPanel}>
                <Text style={styles.cardTitle}>Offer code</Text>
                <Field
                  label="Coupon code"
                  value={campaignCodeInput}
                  onChangeText={(value) => {
                    setCampaignCodeInput(value.toUpperCase());
                    setCampaignValidation(null);
                  }}
                  placeholder="Enter a coupon code"
                  maxLength={48}
                />
                <View style={styles.inlineActions}>
                  <Button
                    label={busy ? "Checking…" : "Validate offer"}
                    compact
                    onPress={validateCampaignCode}
                    disabled={busy || !user}
                  />
                  <Button
                    label="Browse offers"
                    kind="secondary"
                    compact
                    onPress={() => navigateSection("offers")}
                    disabled={busy}
                  />
                </View>
                {campaignValidation?.signature === checkoutCampaignSignature ? (
                  <Text style={styles.inlineLink}>
                    {campaignValidation.code} applied · save {money(campaignValidation.discountAmount)}
                  </Text>
                ) : null}
                {!scheduledOrder && campaigns.some((offer) => offer.campaign_type === "preorder") ? (
                  <Text style={styles.choiceDetail}>Pre-order offers are available only for future scheduled orders.</Text>
                ) : null}
              </View>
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
                    {config?.upi?.id ? (
                      <View style={styles.upiIdRow}>
                        <Text style={styles.upiId}>Pay to {config.upi.id}</Text>
                        <Pressable accessibilityRole="button" onPress={copyUpiId}><Text style={styles.inlineLink}>Copy UPI ID</Text></Pressable>
                      </View>
                    ) : null}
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
            {discount > 0 ? <SummaryLine label={appliedCampaignDiscount ? `Offer${campaignValidation?.code ? ` (${campaignValidation.code})` : ""}` : `Discount (${config?.fees.discountPercent}%)`} value={`−${money(discount)}`} /> : null}
            <SummaryLine label={`Tax${config?.fees.taxRate ? ` (${config.fees.taxRate}%)` : ""}`} value={money(tax)} />
            {fulfillment === "delivery" ? <SummaryLine label="Delivery" value={money(deliveryFee)} /> : null}
            {welcomeDeliveryDiscount > 0 ? <SummaryLine label="First delivery welcome offer" value={`−${money(welcomeDeliveryDiscount)}`} /> : null}
            <View style={[styles.summaryRow, styles.summaryTotal]}><Text style={styles.totalLabel}>Total</Text><Text style={styles.totalValue}>{money(total)}</Text></View>
            <Button label={busy ? "Please wait…" : user ? "Place order" : "Sign in to checkout"} onPress={user ? placeOrder : openCheckout} disabled={busy || !config?.orderingEnabled} />
            {!user ? <Button label="Create account" kind="secondary" onPress={() => { setReturnToCheckout(true); setAuthMode("register"); setScreen("account"); }} disabled={busy} /> : null}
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
          {authMode === "register" ? <Field label="Birthday (optional, YYYY-MM-DD)" value={authForm.birth_date} onChangeText={(v) => setAuthForm({ ...authForm, birth_date: v })} placeholder="YYYY-MM-DD" /> : null}
          <Field label="Password" value={authForm.password} secureTextEntry allowPasswordToggle onChangeText={(v) => setAuthForm({ ...authForm, password: v })} />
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
            <Field label="Birthday (optional, YYYY-MM-DD)" value={profileForm.birth_date} onChangeText={(v) => setProfileForm({ ...profileForm, birth_date: v })} placeholder="YYYY-MM-DD" />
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
                </View>
                <View style={styles.addressActions}>
                  <Pressable onPress={() => beginEditAddress(address)}><Text style={styles.inlineLink}>Edit</Text></Pressable>
                  {!address.is_default ? <Pressable onPress={() => markDefaultAddress(address)}><Text style={styles.inlineLink}>Make default</Text></Pressable> : null}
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
    <View style={[styles.contentPanel, styles.ordersContent]}>
      <SectionTitle title="Your Orders" subtitle="Every good meal has a story. Here's yours." />
      {!user ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Sign in to view your orders and track your deliveries.</Text>
          <View style={styles.inlineActions}>
            <Button label="Login" onPress={() => { setAuthMode("login"); setScreen("account"); }} />
            <Button label="Create account" kind="secondary" onPress={() => { setAuthMode("register"); setScreen("account"); }} />
          </View>
        </View>
      ) : busy && !orders.length ? (
        <View style={styles.stateBox}><ActivityIndicator color={COLORS.green} /><Text style={styles.stateText}>Loading your orders…</Text></View>
      ) : orders.length ? (
        <>
          <View style={styles.ordersToolbar}>
            <View style={[styles.orderFilterTabs, narrow && styles.orderFilterTabsNarrow]}>
              {([
                ["all", "All Orders"],
                ["active", "Active & Pending"],
                ["completed", "Completed"],
                ["cancelled", "Cancelled"],
              ] as const).map(([value, label]) => (
                <Pressable
                  key={value}
                  accessibilityRole="button"
                  onPress={() => setOrderFilter(value)}
                  style={[styles.orderFilterTab, orderFilter === value && styles.orderFilterTabActive]}
                >
                  <Text numberOfLines={1} style={[styles.orderFilterText, orderFilter === value && styles.orderFilterTextActive]}>{label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={[styles.orderSearchWrap, narrow && styles.orderSearchWrapNarrow]}>
              <Text style={styles.orderSearchIcon}>⌕</Text>
              <TextInput
                value={orderSearch}
                onChangeText={setOrderSearch}
                placeholder="Search order ID, item name..."
                placeholderTextColor="#a5aaa5"
                style={styles.orderSearchInput}
              />
            </View>
          </View>
          <View style={styles.orderList}>
            {orders
              .filter((order) => orderMatchesFilter(order, orderFilter))
              .filter((order) => {
                if (!orderSearch.trim()) return true;
                const query = orderSearch.trim().toLowerCase();
                const haystack = [
                  orderId(order),
                  order.orderNumber,
                  ...(order.items || []).map((line) => line.name),
                ].filter(Boolean).join(" ");
                return haystack.toLowerCase().includes(query);
              })
              .map((order) => {
                const status = normalizedOrderStatus(order);
                const isActive = status !== "COMPLETED" && status !== "CANCELLED";
                const catalog = menuItemsById(categories);
                const thumbnails = (order.items || []).slice(0, 4).map((line) => {
                  const item = line.menuItemId == null ? undefined : catalog.get(String(line.menuItemId));
                  return item?.imageUrl || null;
                }).filter((value): value is string => Boolean(value));
                return (
                  <View key={orderId(order)} style={styles.orderCard}>
                    <View style={styles.orderCardTop}>
                      <View style={[styles.orderCardIcon, status === "COMPLETED" && styles.orderCardIconComplete]}>
                        <Text style={[styles.orderIconText, status === "COMPLETED" && styles.orderIconTextComplete]}>✦</Text>
                      </View>
                      <View style={styles.orderCardHeaderCopy}>
                        <View style={styles.orderTitleRow}>
                          <Text style={styles.orderName} numberOfLines={1}>Order #{order.orderNumber || orderId(order)}</Text>
                          <StatusPill label={titleCase(status)} status={status} />
                        </View>
                        <Text style={styles.orderMeta}>
                          {orderDate(order)}{order.fulfillmentType ? ` · ${titleCase(order.fulfillmentType)}` : ""}
                        </Text>
                      </View>
                    </View>
                    {thumbnails.length ? (
                      <View style={styles.orderThumbnails}>
                        {thumbnails.map((uri, index) => (
                          <Image key={`${uri}-${index}`} source={{ uri }} style={styles.orderThumbnail} resizeMode="cover" />
                        ))}
                        {(order.items || []).length > thumbnails.length ? (
                          <View style={[styles.orderThumbnail, styles.orderThumbnailMore]}>
                            <Text style={styles.orderThumbnailMoreText}>+{(order.items || []).length - thumbnails.length}</Text>
                          </View>
                        ) : null}
                      </View>
                    ) : (
                      <View style={styles.orderItemCount}>
                        <Text style={styles.orderItemCountText}>{(order.items || []).reduce((sum, line) => sum + Number(line.quantity || 0), 0)} items · {titleCase(order.fulfillmentType || "pickup")}</Text>
                      </View>
                    )}
                    <View style={styles.orderCardBottom}>
                      <Text style={styles.orderPrice}>{money(orderTotal(order))}</Text>
                      <View style={styles.orderCardActions}>
                        {isActive ? (
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => {
                              setSelectedOrder(order);
                              setCancelConfirmationOpen(false);
                              setScreen("order");
                              void run(async () => { await refreshOrder(order.id); });
                            }}
                            style={styles.orderActionSecondary}
                          >
                            <Text style={styles.orderActionSecondaryText}>Track Order</Text>
                          </Pressable>
                        ) : status === "COMPLETED" ? (
                          <Pressable accessibilityRole="button" onPress={() => reorderOrder(order)} style={styles.orderActionSecondary}>
                            <Text style={styles.orderActionSecondaryText}>Reorder</Text>
                          </Pressable>
                        ) : null}
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => {
                            setSelectedOrder(order);
                            setCancelConfirmationOpen(false);
                            setScreen("order");
                            void run(async () => { await refreshOrder(order.id); });
                          }}
                          style={styles.orderActionPrimary}
                        >
                          <Text style={styles.orderActionPrimaryText}>View Details</Text>
                          <Text style={styles.orderActionArrow}>›</Text>
                        </Pressable>
                      </View>
                    </View>
                  </View>
                );
              })}
          </View>
        </>
      ) : (
        <View style={styles.emptyCard}><Text style={styles.emptyIcon}>✦</Text><Text style={styles.emptyTitle}>No orders just yet</Text><Text style={styles.stateText}>When you place an order, you'll find it right here.</Text><Button label="Explore menu" onPress={() => setScreen("home")} /></View>
      )}
    </View>
  );

  const renderWishlist = () => {
    const items = categories.flatMap((category) =>
      category.items
        .filter((item) => wishlist.has(String(item.id)))
        .map((item) => ({ item, category })),
    );
    return (
      <View style={styles.contentPanel}>
        <SectionTitle title="Your Wishlist" subtitle="Your favourite dishes, saved for later." />
        {items.length ? (
          <View style={[styles.productGrid, wide && styles.productGridWide]}>
            {items.map(({ item, category }) => (
              <View key={`wishlist-${String(item.id)}`} style={[styles.productCard, wide && styles.productCardWide, medium && styles.productCardMedium]}>
                <View style={styles.productImageWrap}>
                  {item.imageUrl ? (
                    <Image source={{ uri: item.imageUrl }} style={styles.productImage} resizeMode="cover" />
                  ) : (
                    <View style={styles.foodPlaceholder}><Text style={styles.foodEmoji}>✦</Text><Text style={styles.foodPlaceholderText}>Freshly made</Text></View>
                  )}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.name} from wishlist`}
                    onPress={() => setWishlist((current) => {
                      const next = new Set(current);
                      next.delete(String(item.id));
                      return next;
                    })}
                    style={styles.wishlistButton}
                  >
                    <SvgXml xml={HEART_SVG} width={20} height={20} color="#c84a3a" />
                  </Pressable>
                </View>
                <View style={styles.productInfo}>
                  <Text style={styles.productCategory}>{category.name}</Text>
                  <Pressable accessibilityRole="button" onPress={() => { setSelectedMenuItem(item); setScreen("item"); }}>
                    <Text style={styles.productName}>{item.name}</Text>
                  </Pressable>
                  {item.description ? <Text numberOfLines={2} style={styles.productDescription}>{item.description}</Text> : null}
                  <View style={styles.productBottom}>
                    <Text style={styles.productPrice}>{money(item.price)}</Text>
                    <Button
                      label={cart[String(item.id)] ? `Add more · ${cart[String(item.id)].quantity}` : "Add"}
                      onPress={() => addToCart(item)}
                      disabled={(cart[String(item.id)]?.quantity || 0) >= MAX_ITEM_QUANTITY}
                      compact
                    />
                  </View>
                </View>
              </View>
            ))}
          </View>
        ) : (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyIcon}>♡</Text>
            <Text style={styles.emptyTitle}>Your wishlist is empty</Text>
            <Text style={styles.stateText}>Tap the heart on dishes you want to save for later.</Text>
            <Button label="Browse menu" onPress={() => setScreen("home")} />
          </View>
        )}
      </View>
    );
  };

  const renderNotifications = () => (
    <View style={styles.contentPanel}>
      <SectionTitle title="Order updates" subtitle="Important updates from your Surya Food Hub orders." />
      {!user ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>Sign in to view your private order updates.</Text>
          <View style={styles.inlineActions}>
            <Button label="Login" onPress={() => { setAuthMode("login"); setScreen("account"); }} />
            <Button label="Create account" kind="secondary" onPress={() => { setAuthMode("register"); setScreen("account"); }} />
          </View>
        </View>
      ) : notifications.length ? (
        <View style={styles.notificationList}>
          {notifications.map((notification) => (
            <Pressable key={String(notification.id)} onPress={() => markNotificationRead(notification)} style={[styles.notificationCard, !notification.is_read && styles.notificationUnread]}>
              <View style={styles.notificationHeading}>
                <Text style={styles.orderName}>{notification.title}</Text>
                {!notification.is_read ? <View style={styles.notificationDot} /> : null}
              </View>
              <Text style={styles.statusDescription}>{notification.body}</Text>
              <Text style={styles.orderMeta}>{formatDateTime(notification.created_at)}</Text>
              {notification.data?.order_id != null || notification.data?.orderId != null ? <Text style={styles.inlineLink}>View order update ›</Text> : null}
            </Pressable>
          ))}
        </View>
      ) : (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyIcon}>✦</Text>
          <Text style={styles.emptyTitle}>No updates yet</Text>
          <Text style={styles.stateText}>Order updates will appear here.</Text>
        </View>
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
    const statusIndex =
      currentOrderStatus === "COMPLETED" ? 3 :
      currentOrderStatus === "PREPARING" ? 2 :
      currentOrderStatus === "CONFIRMED" || currentOrderStatus === "ACCEPTED" ? 1 : 0;
    const catalog = menuItemsById(categories);
    return (
      <View style={styles.contentPanel}>
        <View style={styles.orderBreadcrumb}>
          <Pressable onPress={() => { setScreen("orders"); setError(""); }}>
            <Text style={styles.orderBreadcrumbLink}>My Orders</Text>
          </Pressable>
          <Text style={styles.orderBreadcrumbSep}>/</Text>
          <Text style={styles.orderBreadcrumbCurrent} numberOfLines={1}>Order #{order.orderNumber || orderId(order)}</Text>
        </View>
        <View style={styles.detailHeader}>
          <View style={styles.detailHeaderCopy}>
            <Text style={styles.detailTitle}>Order Details</Text>
            <View style={styles.detailDateRow}>
              <Text style={styles.detailDate}>{orderDate(order)}</Text>
              <StatusPill label={titleCase(orderStatus(order))} status={currentOrderStatus} />
            </View>
          </View>
          <View style={styles.detailMeta}>
            <Text style={styles.detailMetaIcon}>{order.fulfillmentType === "delivery" ? "⌖" : "◷"}</Text>
            <View>
              <Text style={styles.detailMetaTitle}>{titleCase(order.fulfillmentType || "pickup")}</Text>
              {order.fulfillmentType === "delivery" ? (
                <Text style={styles.detailMetaText}>Delivered to your saved address</Text>
              ) : (
                <Text style={styles.detailMetaText}>Central Kitchen, 2nd Main Road</Text>
              )}
            </View>
          </View>
        </View>

        {currentOrderStatus !== "CANCELLED" ? (
          <View style={styles.orderProgressCard}>
            {[
              ["Order Placed", "We received your order"],
              ["Payment", currentPaymentStatus === "PAID" ? "Payment confirmed" : "Payment pending"],
              ["Preparing", "Kitchen is preparing"],
              ["Ready for " + titleCase(order.fulfillmentType || "pickup"), "Almost there"],
            ].map(([label, detail], index) => {
              const complete = index < statusIndex || (index === 0);
              const active = index === statusIndex;
              return (
                <View key={label} style={styles.orderProgressStep}>
                  {index > 0 ? <View style={[styles.orderProgressLine, index <= statusIndex && styles.orderProgressLineComplete]} /> : null}
                  <View style={[styles.orderProgressDot, complete && styles.orderProgressDotComplete, active && styles.orderProgressDotActive]}>
                    <Text style={[styles.orderProgressCheck, (complete || active) && styles.orderProgressCheckActive]}>
                      {complete ? "✓" : index + 1}
                    </Text>
                  </View>
                  <Text numberOfLines={1} style={styles.orderProgressLabel}>{label}</Text>
                  <Text numberOfLines={1} style={styles.orderProgressDetail}>{detail}</Text>
                </View>
              );
            })}
          </View>
        ) : null}

        <View style={[styles.orderDetailLayout, wide && styles.orderDetailLayoutWide]}>
          <View style={[styles.detailItemsCard, wide && styles.detailItemsCardWide]}>
            {(order.items || []).map((line, index) => (
              (() => {
                const item = line.menuItemId == null ? undefined : catalog.get(String(line.menuItemId));
                return (
              <View key={`${line.menuItemId || line.name || index}`} style={[styles.orderLine, index > 0 && styles.borderTop]}>
                {item?.imageUrl ? (
                  <Image source={{ uri: item.imageUrl }} style={styles.detailItemImage} resizeMode="cover" />
                ) : (
                  <View style={styles.detailItemPlaceholder}><Text style={styles.detailItemPlaceholderText}>✦</Text></View>
                )}
                <View style={styles.orderLineCopy}>
                  <Text style={styles.detailItemName}>{line.name || "Menu item"}</Text>
                  {item?.variantName ? <Text style={styles.detailItemVariant}>Option · {item.variantName}</Text> : null}
                </View>
                <Text style={styles.detailItemQuantity}>× {line.quantity}</Text>
                {line.subtotal !== undefined || line.price !== undefined ? (
                  <Text style={[styles.lineTotal, styles.detailItemPrice]}>
                    {money(line.subtotal !== undefined ? Number(line.subtotal) : Number(line.price) * line.quantity)}
                  </Text>
                ) : null}
              </View>
                );
              })()
            ))}
            {!order.items?.length ? <Text style={styles.stateText}>Order item details are not available.</Text> : null}
            <View style={styles.detailTotals}>
              {order.subtotal !== undefined ? <SummaryLine label="Item total" value={money(order.subtotal)} /> : null}
              {order.taxAmount !== undefined ? <SummaryLine label="Taxes & Packaging" value={money(order.taxAmount)} /> : null}
              {Number(order.deliveryCharge || 0) > 0 ? <SummaryLine label="Pickup / Delivery Handling" value={money(order.deliveryCharge)} /> : null}
              {Number(order.deliveryDiscountAmount || 0) > 0 ? <SummaryLine label={order.welcomeOffer?.name || "Welcome offer"} value={`−${money(order.deliveryDiscountAmount)}`} /> : null}
              {order.welcomeOffer ? <Text style={styles.choiceDetail}>{order.welcomeOffer.name} applied to this order.</Text> : null}
              {Number(order.discountAmount || 0) > 0 ? <SummaryLine label="Discount" value={`−${money(order.discountAmount)}`} /> : null}
              <View style={[styles.summaryRow, styles.summaryTotal]}><Text style={styles.totalLabel}>Grand Total</Text><Text style={styles.totalValue}>{money(orderTotal(order))}</Text></View>
            </View>
          </View>

          <View style={[styles.detailSideColumn, wide && styles.detailSideColumnWide]}>
            <View style={styles.detailInfoCard}>
              <View style={styles.detailInfoHeader}>
                <View style={styles.detailInfoIcon}><Text style={styles.detailInfoIconText}>⌖</Text></View>
                <Text style={styles.detailInfoTitle}>{order.fulfillmentType === "delivery" ? "Delivery Location" : "Pickup Location"}</Text>
                {order.fulfillmentType === "delivery" ? <Text style={styles.detailInfoLink}>Directions</Text> : null}
              </View>
              {order.fulfillmentType === "delivery" && order.deliveryAddress ? (
                <Text style={styles.detailInfoText}>
                  {[order.deliveryAddress.address_line_1, order.deliveryAddress.address_line_2, order.deliveryAddress.city, order.deliveryAddress.state, order.deliveryAddress.postal_code].filter(Boolean).join(", ")}
                </Text>
              ) : (
                <Text style={styles.detailInfoText}>Surya Food Hub – Central Kitchen, 2nd Main Road</Text>
              )}
            </View>

            <View style={styles.detailInfoCard}>
              <View style={styles.detailInfoHeader}>
                <View style={styles.detailInfoIcon}><Text style={styles.detailInfoIconText}>▣</Text></View>
                <Text style={styles.detailInfoTitle}>Payment Details</Text>
              </View>
              <Text style={styles.detailInfoText}>
                {order.paymentMethod ? titleCase(order.paymentMethod) : "Payment"} · {titleCase(order.paymentStatus || "pending")}
              </Text>
            {String(order.paymentMethod).toLowerCase() === "upi" ? (
              <View style={[styles.upiNote, styles.detailUpiNote]}>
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
            </View>

            {canCancel(order) ? (
              cancelConfirmationOpen ? (
                <View style={styles.cancelConfirmation}>
                  <Text style={styles.statusDescription}>Cancel this order? This cannot be undone.</Text>
                  <View style={styles.inlineActions}>
                    <Button label={busy ? "Cancelling…" : "Confirm cancellation"} kind="danger" onPress={() => {
                      setCancelConfirmationOpen(false);
                      void cancelOrder(order);
                    }} disabled={busy} compact />
                    <Button label="Keep order" kind="quiet" onPress={() => setCancelConfirmationOpen(false)} compact />
                  </View>
                </View>
              ) : <Button label="Cancel order" kind="danger" onPress={() => setCancelConfirmationOpen(true)} disabled={busy} />
            ) : null}
          </View>
        </View>

        <View style={[styles.detailActionBar, narrow && styles.detailActionBarNarrow]}>
          <Pressable accessibilityRole="button" onPress={() => reorderOrder(order)} style={[styles.detailActionButton, styles.detailActionSecondary]}>
            <Text style={styles.detailActionText}>⇄ Reorder Items</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => run(async () => { await refreshOrder(order.id); await loadOrders(); })} style={[styles.detailActionButton, styles.detailActionSecondary]}>
            <Text style={styles.detailActionText}>{busy ? "Refreshing…" : "⟳ Refresh Status"}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setScreen("notifications")} style={[styles.detailActionButton, styles.detailActionSecondary]}>
            <Text style={styles.detailActionText}>♫ Contact Support</Text>
          </Pressable>
        </View>
      </View>
    );
  };

  if (!tokenReady && loading) {
    return <SafeAreaView style={styles.safe}><StatusBar style="dark" /><View style={styles.fullLoading}><LoadingAnimation /><Text style={styles.stateText}>Welcome to Surya Food Hub…</Text></View></SafeAreaView>;
  }

  return (
    <SafeAreaView style={styles.safe} {...backSwipeResponder.panHandlers}>
      <StatusBar style="dark" />
      {renderFilterSheet()}
      {renderHeader()}
      <ScrollView
        style={[styles.pageScroll, Platform.OS === "web" ? WEB_SCROLL_VIEW_STYLE : null]}
        contentContainerStyle={styles.pageContent}
        keyboardShouldPersistTaps="handled"
        refreshControl={Platform.OS === "web" ? undefined : (
          <RefreshControl refreshing={refreshing} onRefresh={() => void refreshCurrentData()} tintColor={COLORS.green} colors={[COLORS.green]} />
        )}
        scrollEventThrottle={16}
        onScroll={(event) => {
          scrollOffset.current = event.nativeEvent.contentOffset.y;
        }}
        onTouchStart={Platform.OS === "web" ? (event) => {
          if (refreshInProgress.current || scrollOffset.current > 0) return;
          const touch = event.nativeEvent.touches[0];
          if (touch) {
            webPullStartY.current = touch.pageY;
            webPullStartX.current = touch.pageX;
          }
        } : undefined}
        onTouchMove={Platform.OS === "web" ? (event) => {
          if (webPullStartY.current === null || webPullStartX.current === null || refreshInProgress.current) return;
          const touch = event.nativeEvent.touches[0];
          if (!touch) return;
          const distance = touch.pageY - webPullStartY.current;
          const horizontalDistance = touch.pageX - webPullStartX.current;
          if (distance <= 0 || Math.abs(horizontalDistance) > distance) {
            webPullDistanceRef.current = 0;
            setWebPullDistance(0);
            return;
          }
          webPullDistanceRef.current = Math.min(distance, 80);
          setWebPullDistance(webPullDistanceRef.current);
        } : undefined}
        onTouchEnd={Platform.OS === "web" ? () => finishWebPull() : undefined}
        onTouchCancel={Platform.OS === "web" ? () => finishWebPull(false) : undefined}
      >
        {Platform.OS === "web" && (refreshing || webPullDistance > 12) ? (
          <View style={styles.webRefreshIndicator} pointerEvents="none">
            {refreshing ? <ActivityIndicator size="small" color={COLORS.green} /> : null}
            <Text style={styles.webRefreshLabel}>
              {refreshing ? "Refreshing…" : webPullDistance >= 64 ? "Release to refresh" : "Pull to refresh"}
            </Text>
          </View>
        ) : null}
        <Animated.View style={[styles.appShell, wide && styles.appShellWide, compact && styles.appShellCompact, narrow && styles.appShellNarrow, { opacity: screenTransition }]}>
          {renderErrors()}
          {screen === "home" ? renderMenu() : null}
          {screen === "offers" ? renderOffers() : null}
          {screen === "item" ? renderItemDetails() : null}
          {screen === "cart" ? renderCart() : null}
          {screen === "account" ? renderAccount() : null}
          {screen === "orders" ? renderOrders() : null}
          {screen === "notifications" ? renderNotifications() : null}
          {screen === "wishlist" ? renderWishlist() : null}
          {screen === "order" ? renderOrderDetail() : null}
          {screen === "orderConfirmed" ? renderOrderConfirmation() : null}
        </Animated.View>
        {renderFooter()}
      </ScrollView>
      {screen !== "cart" && itemCount > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Checkout, ${itemCount} item${itemCount === 1 ? "" : "s"}`}
          onPress={() => setScreen("cart")}
          style={styles.cartActionBar}
        >
          <Text style={styles.cartActionLabel}>{itemCount} item{itemCount === 1 ? "" : "s"} added</Text>
          <Text style={styles.cartActionLink}>Checkout ›</Text>
        </Pressable>
      ) : null}
      {renderMobileNavigation()}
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

function StatusPill({ label, status }: { label: string; status?: string }) {
  const normalized = String(status || "").toUpperCase();
  const tone =
    normalized === "COMPLETED" ? styles.statusPillComplete :
    normalized === "CANCELLED" ? styles.statusPillCancelled :
    normalized.includes("PENDING") || normalized === "NEW" ? styles.statusPillPending :
    styles.statusPill;
  return <View style={[styles.statusPill, tone]}><Text style={styles.statusPillText}>{label}</Text></View>;
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.cream },
  header: { backgroundColor: COLORS.paper, borderBottomWidth: 1, borderBottomColor: COLORS.line, zIndex: 2 },
  headerInner: { width: "100%", maxWidth: 1240, minHeight: 82, alignSelf: "center", paddingHorizontal: 26, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  headerCompact: { minHeight: 66, paddingHorizontal: 12 },
  headerNarrow: { minHeight: 58, paddingHorizontal: 10 },
  brand: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 },
  logo: { width: 56, height: 56 },
  logoNarrow: { width: 44, height: 44 },
  brandName: { color: COLORS.green, fontSize: 19, fontWeight: "800", letterSpacing: -0.5 },
  brandNameNarrow: { fontSize: 16 },
  brandTag: { color: COLORS.muted, fontSize: 11, marginTop: 3, letterSpacing: 0.2 },
  navigation: { flexDirection: "row", alignItems: "center", gap: 6 },
  mobileNavigation: { minHeight: 72, flexDirection: "row", alignItems: "center", justifyContent: "space-around", borderTopWidth: 1, borderTopColor: "#e9ece5", paddingHorizontal: 4, paddingTop: 5, paddingBottom: 5, backgroundColor: COLORS.paper, shadowColor: "#183c2c", shadowOpacity: 0.08, shadowRadius: 12, shadowOffset: { width: 0, height: -4 }, elevation: 12 },
  mobileNavLink: { flex: 1, minWidth: 0, minHeight: 60, alignItems: "center", justifyContent: "center", paddingHorizontal: 1, paddingVertical: 3, borderRadius: 14, gap: 3 },
  mobileNavIconWrap: { width: 48, height: 31, alignItems: "center", justifyContent: "center", position: "relative" },
  mobileNavActivePill: { position: "absolute", width: 46, height: 30, borderRadius: 15, backgroundColor: COLORS.green },
  mobileNavText: { maxWidth: "100%", color: COLORS.muted, fontSize: 10, fontWeight: "600", letterSpacing: -0.15 },
  mobileNavTextActive: { color: COLORS.green, fontWeight: "800" },
  mobileNavBadge: { position: "absolute", top: -3, right: 3, minWidth: 17, height: 17, paddingHorizontal: 4, borderRadius: 9, overflow: "hidden", backgroundColor: "#c84a3a", color: "#fff", textAlign: "center", fontWeight: "800", fontSize: 9, lineHeight: 17, borderWidth: 2, borderColor: COLORS.paper },
  navLink: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 20 },
  notificationNavLink: { width: 42, height: 42, paddingHorizontal: 0, alignItems: "center", justifyContent: "center" },
  notificationIconWrap: { width: 28, height: 28, alignItems: "center", justifyContent: "center", position: "relative" },
  notificationBadge: { position: "absolute", top: -7, right: -10, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, overflow: "hidden", backgroundColor: "#c84a3a", color: "#fff", textAlign: "center", fontWeight: "800", fontSize: 9, lineHeight: 18, borderWidth: 2, borderColor: COLORS.paper },
  mobileNotificationNavLink: { justifyContent: "center" },
  mobileNotificationIconWrap: { width: 30, height: 30, alignItems: "center", justifyContent: "center", position: "relative" },
  mobileNotificationBadge: { top: -5, right: -8 },
  navLinkActive: { backgroundColor: "#edf4ee" },
  navText: { color: COLORS.muted, fontSize: 13, fontWeight: "600" },
  navTextActive: { color: COLORS.green, fontWeight: "700" },
  cartButton: { width: 42, height: 42, marginLeft: 4, alignItems: "center", justifyContent: "center", position: "relative" },
  cartIcon: { color: COLORS.green, fontSize: 21 },
  cartCount: { position: "absolute", top: 0, right: 0, minWidth: 17, height: 17, paddingHorizontal: 4, borderRadius: 9, overflow: "hidden", backgroundColor: COLORS.green, color: "#fff", textAlign: "center", fontWeight: "800", fontSize: 10, lineHeight: 17 },
  pageScroll: { flex: 1 },
  pageContent: { flexGrow: 1 },
  webRefreshIndicator: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  webRefreshLabel: { color: COLORS.muted, fontSize: 12, fontWeight: "600" },
  appShell: { width: "100%", maxWidth: 1240, alignSelf: "center", paddingHorizontal: 24, paddingBottom: 44 },
  appShellWide: { paddingHorizontal: 34 },
  appShellCompact: { paddingHorizontal: 18 },
  appShellNarrow: { paddingHorizontal: 14 },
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
  homeBannerCarousel: { width: "100%", alignItems: "center", marginTop: 26, marginBottom: 36 },
  homeBannerDefaultSlide: { width: "100%", borderRadius: 24, backgroundColor: "#f1eadc", flexDirection: "row", alignItems: "center", justifyContent: "space-between", overflow: "hidden" },
  homeBannerImage: { width: "100%", height: "100%", borderRadius: 24, backgroundColor: "#f1eadc" },
  bannerEyebrowCompact: { fontSize: 9, letterSpacing: 1.4, marginBottom: 8 },
  bannerTitleCompact: { fontSize: 29, lineHeight: 33, letterSpacing: -1 },
  bannerSubtitleCompact: { fontSize: 11, lineHeight: 16, marginTop: 6, marginBottom: 9 },
  homeBannerDots: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 7, marginTop: 12, paddingVertical: 2 },
  homeBannerDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: "#d4d8d1" },
  homeBannerDotActive: { width: 20, backgroundColor: COLORS.green },
  premiumOffers: { flexDirection: "row", justifyContent: "space-around", alignItems: "flex-start", flexWrap: "wrap", gap: 10, marginBottom: 20 },
  premiumOfferItem: { width: 104, maxWidth: "18%", minWidth: 72, alignItems: "center", paddingVertical: 8 },
  premiumOfferIcon: { width: 58, height: 58, borderRadius: 29, backgroundColor: "#f6efe2", borderWidth: 1, borderColor: "#eadfc9", alignItems: "center", justifyContent: "center", marginBottom: 8 },
  premiumOfferIconText: { color: COLORS.orange, fontSize: 21, fontWeight: "900" },
  premiumOfferTitle: { color: COLORS.text, fontSize: 11, fontWeight: "800", textAlign: "center" },
  premiumOfferSubtitle: { color: COLORS.muted, fontSize: 9, marginTop: 3, textAlign: "center" },
  homeNotificationCard: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 20, padding: 13, borderRadius: 13, backgroundColor: "#f8f7f2", borderWidth: 1, borderColor: COLORS.line },
  homeNotificationIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#edf4e8", alignItems: "center", justifyContent: "center" },
  homeNotificationIconText: { color: COLORS.green, fontSize: 17 },
  homeNotificationCopy: { flex: 1, minWidth: 0 },
  homeNotificationTitle: { color: COLORS.text, fontSize: 12, fontWeight: "800" },
  homeNotificationBody: { color: COLORS.muted, fontSize: 10, marginTop: 3 },
  homeNotificationBadge: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: "#c84a3a", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  homeNotificationBadgeText: { color: "#fff", fontSize: 9, fontWeight: "800" },
  homeNotificationArrow: { color: COLORS.muted, fontSize: 20 },
  menuArea: { paddingBottom: 20 },
  menuHeadingRow: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 12 },
  menuHeadingRowCompact: { alignItems: "flex-start", flexDirection: "column", gap: 0 },
  sectionTitleWrap: { marginBottom: 20 },
  sectionTitle: { fontSize: 27, color: COLORS.dark, fontWeight: "800", letterSpacing: -0.7 },
  sectionSubtitle: { marginTop: 5, color: COLORS.muted, fontSize: 14, lineHeight: 21 },
  closedBadge: { color: COLORS.red, backgroundColor: "#fae9e4", borderRadius: 20, paddingHorizontal: 12, paddingVertical: 7, fontSize: 12, fontWeight: "700" },
  searchBox: { minHeight: 52, borderColor: COLORS.line, borderWidth: 1, borderRadius: 13, backgroundColor: COLORS.paper, flexDirection: "row", alignItems: "center", paddingHorizontal: 14, marginBottom: 16 },
  searchIcon: { color: COLORS.muted, fontSize: 24, marginRight: 9 },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 14, paddingVertical: 12 },
  categorySection: { marginBottom: 18 },
  categorySectionTitle: { color: COLORS.text, fontSize: 15, fontWeight: "800", marginBottom: 10 },
  categoryCardRow: { gap: 10, paddingRight: 12 },
  categoryCard: { width: 112, borderRadius: 12, borderWidth: 1, borderColor: COLORS.line, backgroundColor: COLORS.paper, padding: 7, alignItems: "center" },
  categoryCardSelected: { borderColor: COLORS.green, backgroundColor: "#f3f7f1" },
  categoryCardImage: { width: 96, height: 70, borderRadius: 9 },
  categoryCardImagePlaceholder: { width: 96, height: 70, borderRadius: 9, backgroundColor: "#f3eddf", alignItems: "center", justifyContent: "center" },
  categoryCardPlaceholderText: { color: "#bf8b4e", fontSize: 20 },
  categoryCardName: { width: "100%", color: COLORS.text, fontSize: 11, fontWeight: "800", textAlign: "center", marginTop: 7 },
  menuToolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 10, flexWrap: "wrap" },
  menuToolbarButton: { flexDirection: "row", alignItems: "center", minHeight: 36, paddingHorizontal: 11, borderWidth: 1, borderColor: COLORS.line, borderRadius: 9, backgroundColor: COLORS.paper, gap: 7 },
  menuToolbarIcon: { color: COLORS.green, fontSize: 16 },
  menuToolbarText: { color: COLORS.text, fontSize: 11, fontWeight: "700" },
  filterModalBackdrop: { flex: 1, backgroundColor: "rgba(20, 42, 32, 0.42)", justifyContent: "flex-end" },
  filterModalDismiss: { flex: 1 },
  filterSheet: { width: "100%", maxHeight: "82%", alignSelf: "center", backgroundColor: COLORS.paper, borderTopLeftRadius: 22, borderTopRightRadius: 22, paddingHorizontal: 18, paddingBottom: 14 },
  filterSheetCompact: { maxHeight: "88%" },
  filterSheetHandle: { width: 44, height: 4, borderRadius: 2, backgroundColor: "#d8ddd6", alignSelf: "center", marginTop: 8, marginBottom: 4 },
  filterSheetHeader: { height: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: 1, borderBottomColor: COLORS.line },
  filterSheetTitle: { color: COLORS.text, fontSize: 17, fontWeight: "900" },
  filterSheetClose: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  filterSheetCloseText: { color: COLORS.muted, fontSize: 25, lineHeight: 28 },
  filterSheetContent: { paddingTop: 10, paddingBottom: 12 },
  filterSectionTitle: { color: COLORS.text, fontSize: 12, fontWeight: "900", marginTop: 8, marginBottom: 8 },
  filterOptionRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  filterOption: { minHeight: 36, alignItems: "center", justifyContent: "center", borderRadius: 18, borderWidth: 1, borderColor: COLORS.line, backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 8 },
  filterOptionSelected: { borderColor: COLORS.green, backgroundColor: "#edf4ee" },
  filterOptionText: { color: COLORS.muted, fontSize: 11, fontWeight: "700" },
  filterOptionTextSelected: { color: COLORS.green },
  filterSheetActions: { flexDirection: "row", gap: 9, paddingTop: 10, borderTopWidth: 1, borderTopColor: COLORS.line },
  filterClearButton: { flex: 1, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10, borderWidth: 1, borderColor: COLORS.line, backgroundColor: "#fff" },
  filterClearText: { color: COLORS.text, fontSize: 12, fontWeight: "800" },
  filterApplyButton: { flex: 1.5, minHeight: 44, alignItems: "center", justifyContent: "center", borderRadius: 10, backgroundColor: COLORS.green },
  filterApplyText: { color: "#fff", fontSize: 12, fontWeight: "900" },
  sortControl: { flexDirection: "row", alignItems: "center", gap: 4, flexWrap: "wrap" },
  sortLabel: { color: COLORS.muted, fontSize: 10, marginRight: 3 },
  sortOption: { paddingHorizontal: 7, paddingVertical: 7, borderRadius: 7, backgroundColor: "#f2f0e9" },
  sortOptionActive: { backgroundColor: COLORS.green },
  sortOptionText: { color: COLORS.muted, fontSize: 9, fontWeight: "700" },
  sortOptionTextActive: { color: "#fff" },
  sortPriceButton: { width: 36, height: 36, alignItems: "center", justifyContent: "center", borderRadius: 11, backgroundColor: "#f2f0e9", borderWidth: 1, borderColor: "transparent" },
  sortPriceButtonActive: { backgroundColor: "#edf4ee", borderColor: "#cbdccf" },
  clearSearch: { color: COLORS.green, fontWeight: "700", fontSize: 12, padding: 8 },
  filterHeading: { color: COLORS.muted, fontSize: 11, fontWeight: "800", marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.8 },
  foodTypeFilterRow: { gap: 9, paddingBottom: 13, paddingRight: 14 },
  foodTypeFilterPill: { borderRadius: 24, paddingHorizontal: 17, paddingVertical: 9, backgroundColor: "#fff", borderWidth: 1, borderColor: "#ddd9cf" },
  foodTypeFilterPillSelected: { backgroundColor: "#e9f3e8", borderColor: COLORS.green },
  foodTypeFilterText: { color: "#67746b", fontSize: 12, fontWeight: "700" },
  foodTypeFilterTextSelected: { color: COLORS.green },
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
  wishlistButton: { position: "absolute", right: 10, top: 10, width: 38, height: 38, borderRadius: 19, backgroundColor: "#ffffff", alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#e5e3da", zIndex: 20, elevation: 6, shadowColor: "#000", shadowOpacity: 0.12, shadowRadius: 4, shadowOffset: { width: 0, height: 2 } },
  wishlistIcon: { color: COLORS.muted, fontSize: 18, lineHeight: 20 },
  wishlistIconSelected: { color: "#c84a3a" },
  productBadges: { position: "absolute", left: 10, bottom: 10, alignItems: "flex-start", gap: 5, maxWidth: "70%" },
  productBadge: { color: COLORS.green, fontSize: 9, fontWeight: "800", backgroundColor: "#fffaf0ed", borderRadius: 12, overflow: "hidden", paddingHorizontal: 8, paddingVertical: 5 },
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
  itemDetailCard: { backgroundColor: COLORS.paper, borderRadius: 17, borderWidth: 1, borderColor: COLORS.line, padding: 16, gap: 20 },
  itemDetailCardWide: { flexDirection: "row", alignItems: "center", padding: 22 },
  itemDetailImage: { width: "100%", height: 250, borderRadius: 13, overflow: "hidden" },
  itemDetailImageWide: { width: "48%", height: 310 },
  itemDetailCopy: { flex: 1 },
  itemDetailTitle: { color: COLORS.text, fontSize: 27, lineHeight: 34, fontWeight: "800", marginTop: 7 },
  itemDetailDescription: { color: COLORS.muted, fontSize: 14, lineHeight: 22, marginTop: 13 },
  itemDetailPrice: { color: COLORS.green, fontSize: 23, fontWeight: "800", marginTop: 16, marginBottom: 8 },
  itemWishlistButton: { alignSelf: "flex-start", minHeight: 36, justifyContent: "center", marginBottom: 10 },
  itemWishlistText: { color: COLORS.muted, fontSize: 12, fontWeight: "800" },
  itemWishlistTextSelected: { color: "#c84a3a" },
  relatedItems: { marginTop: 30 },
  relatedItem: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 13, borderTopWidth: 1, borderTopColor: COLORS.line },
  cartRecovery: { backgroundColor: "#fff6e5", borderWidth: 1, borderColor: "#ead9b7", borderRadius: 13, padding: 15, alignItems: "center", marginBottom: 16 },
  guestCheckoutPrompt: { alignItems: "flex-start", backgroundColor: "#f6f8f2", borderRadius: 12, padding: 14, marginTop: 10 },
  unavailableLabel: { color: COLORS.red, fontSize: 10, fontWeight: "700", marginTop: 4 },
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
  preorderPanel: { borderTopWidth: 1, borderTopColor: COLORS.line, marginTop: 20, paddingTop: 18 },
  couponPanel: { borderTopWidth: 1, borderTopColor: COLORS.line, marginTop: 20, paddingTop: 18 },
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
  secureNote: { color: COLORS.muted, fontSize: 11, lineHeight: 17, textAlign: "center", marginTop: 12 },
  cartLine: { flexDirection: "row", alignItems: "center", minHeight: 78, paddingVertical: 13, gap: 13 },
  cartLineCompact: { flexWrap: "wrap", columnGap: 10, rowGap: 8 },
  borderTop: { borderTopWidth: 1, borderTopColor: COLORS.line },
  cartThumb: { width: 52, height: 52, borderRadius: 12, backgroundColor: "#f3eddf", alignItems: "center", justifyContent: "center" },
  cartThumbIcon: { color: "#c28b4e", fontSize: 22 },
  cartItemCopy: { flex: 1, minWidth: 80 },
  cartItemCopyCompact: { minWidth: 130 },
  quantityStepper: { flexDirection: "row", alignItems: "center", gap: 10 },
  quantityLimitHint: { color: COLORS.muted, fontSize: 11, marginTop: -8, marginBottom: 8 },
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
  upiIdRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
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
  passwordInputWrap: { position: "relative" },
  passwordInput: { width: "100%", paddingRight: 48 },
  passwordToggle: { position: "absolute", right: 2, top: 1, width: 42, height: 43, alignItems: "center", justifyContent: "center" },
  inputMultiline: { minHeight: 76, textAlignVertical: "top" },
  twoFields: { flexDirection: "row", gap: 12, flexWrap: "wrap" },
  accountLayout: { gap: 2 },
  addressForm: { marginTop: 15, padding: 14, borderRadius: 12, backgroundColor: "#faf9f5", borderWidth: 1, borderColor: COLORS.line },
  addressCoordinateHint: { color: COLORS.muted, fontSize: 11, marginBottom: 9 },
  inlineActions: { flexDirection: "row", gap: 9, alignItems: "center" },
  savedAddress: { flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: 1, borderTopColor: COLORS.line, paddingVertical: 15 },
  addressIcon: { width: 39, height: 39, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#f1f4eb" },
  addressIconText: { color: COLORS.green, fontSize: 20 },
  addressActions: { flexDirection: "row", gap: 4, flexWrap: "wrap", justifyContent: "flex-end" },
  deleteLink: { color: COLORS.red, fontSize: 12, fontWeight: "700", padding: 5 },
  orderList: { gap: 12 },
  ordersContent: { paddingTop: 28 },
  ordersToolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 14, flexWrap: "wrap" },
  orderFilterTabs: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4, backgroundColor: "#f1f0eb", borderRadius: 12, padding: 4 },
  orderFilterTabsNarrow: { width: "100%" },
  orderFilterTab: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  orderFilterTabActive: { backgroundColor: "#fff", shadowColor: "#000", shadowOpacity: 0.05, shadowRadius: 3, elevation: 1 },
  orderFilterText: { color: COLORS.muted, fontSize: 11, fontWeight: "700" },
  orderFilterTextActive: { color: COLORS.text },
  orderSearchWrap: { flexDirection: "row", alignItems: "center", width: 230, height: 38, borderWidth: 1, borderColor: COLORS.line, borderRadius: 9, backgroundColor: "#fff", paddingHorizontal: 10 },
  orderSearchWrapNarrow: { width: "100%" },
  orderSearchIcon: { color: COLORS.muted, fontSize: 16, marginRight: 7 },
  orderSearchInput: { flex: 1, height: 36, color: COLORS.text, fontSize: 11 },
  notificationList: { gap: 10 },
  notificationCard: { backgroundColor: COLORS.paper, borderColor: COLORS.line, borderWidth: 1, borderRadius: 14, padding: 16 },
  notificationUnread: { borderColor: "#b6cdb4", backgroundColor: "#f8fbf6" },
  notificationHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  notificationDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.orange },
  orderCard: { backgroundColor: COLORS.paper, borderColor: COLORS.line, borderWidth: 1, borderRadius: 15, padding: 16, marginBottom: 2 },
  orderCardTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  orderCardIcon: { width: 48, height: 48, borderRadius: 14, backgroundColor: "#f3eddf", alignItems: "center", justifyContent: "center" },
  orderCardIconComplete: { backgroundColor: "#edf7ee" },
  orderIconText: { color: "#bf8b4e", fontSize: 22 },
  orderIconTextComplete: { color: COLORS.green },
  orderCardHeaderCopy: { flex: 1, minWidth: 0 },
  orderTitleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" },
  orderThumbnails: { flexDirection: "row", gap: 7, marginTop: 12 },
  orderThumbnail: { width: 42, height: 42, borderRadius: 9, backgroundColor: "#f3eddf" },
  orderThumbnailMore: { alignItems: "center", justifyContent: "center", backgroundColor: "#f0f1ec" },
  orderThumbnailMoreText: { color: COLORS.muted, fontSize: 11, fontWeight: "800" },
  orderItemCount: { marginTop: 12 },
  orderItemCountText: { color: COLORS.muted, fontSize: 11 },
  orderCardBottom: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: COLORS.line },
  orderCardActions: { flexDirection: "row", alignItems: "center", gap: 7, flexWrap: "wrap", justifyContent: "flex-end" },
  orderActionSecondary: { minHeight: 32, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: COLORS.line, borderRadius: 8, paddingHorizontal: 10, backgroundColor: "#fff" },
  orderActionSecondaryText: { color: COLORS.text, fontSize: 10, fontWeight: "700" },
  orderActionPrimary: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: 5, borderRadius: 8, paddingHorizontal: 10, backgroundColor: "#f1f5ef" },
  orderActionPrimaryText: { color: COLORS.green, fontSize: 10, fontWeight: "800" },
  orderActionArrow: { color: COLORS.green, fontSize: 16, lineHeight: 16 },
  orderCardBody: { flex: 1 },
  orderName: { color: COLORS.text, fontSize: 14, fontWeight: "800" },
  orderPrice: { color: COLORS.green, fontSize: 15, fontWeight: "800" },
  orderMeta: { color: COLORS.muted, fontSize: 11, marginTop: 4 },
  statusLine: { flexDirection: "row", alignItems: "center", gap: 9, marginTop: 8, flexWrap: "wrap" },
  statusPill: { borderRadius: 15, backgroundColor: "#edf4e8", paddingHorizontal: 10, paddingVertical: 5 },
  statusPillComplete: { backgroundColor: "#e7f3e8" },
  statusPillCancelled: { backgroundColor: "#fdebe6" },
  statusPillPending: { backgroundColor: "#f6eddb" },
  statusPillText: { color: COLORS.green, fontSize: 10, fontWeight: "800" },
  paymentStatus: { color: COLORS.muted, fontSize: 10 },
  chevron: { color: "#9aa59c", fontSize: 25, marginHorizontal: 3 },
  backLink: { alignSelf: "flex-start", paddingVertical: 10, paddingRight: 15 },
  backLinkText: { color: COLORS.green, fontWeight: "700", fontSize: 13 },
  orderBreadcrumb: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  orderBreadcrumbLink: { color: COLORS.muted, fontSize: 11 },
  orderBreadcrumbSep: { color: "#aab0a8", fontSize: 11 },
  orderBreadcrumbCurrent: { color: COLORS.text, fontSize: 11, fontWeight: "700", flexShrink: 1 },
  detailHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: COLORS.paper, borderRadius: 15, borderWidth: 1, borderColor: COLORS.line, padding: 18, marginBottom: 12, flexWrap: "wrap", gap: 12 },
  detailHeaderCopy: { flex: 1, minWidth: 220 },
  detailDateRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 7, flexWrap: "wrap" },
  detailDate: { color: COLORS.muted, fontSize: 11 },
  detailMeta: { flexDirection: "row", alignItems: "center", gap: 8 },
  detailMetaIcon: { color: COLORS.orange, fontSize: 16 },
  detailMetaTitle: { color: COLORS.text, fontSize: 12, fontWeight: "800" },
  detailMetaText: { color: COLORS.muted, fontSize: 10, marginTop: 2 },
  orderProgressCard: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", backgroundColor: COLORS.paper, borderRadius: 15, borderWidth: 1, borderColor: COLORS.line, paddingHorizontal: 18, paddingVertical: 20, marginBottom: 12 },
  orderProgressStep: { flex: 1, alignItems: "center", position: "relative", minWidth: 70 },
  orderProgressLine: { position: "absolute", left: "-50%", right: "50%", top: 14, height: 2, backgroundColor: "#dfe4dc" },
  orderProgressLineComplete: { backgroundColor: COLORS.green },
  orderProgressDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "#dfe4dc", backgroundColor: "#fff", alignItems: "center", justifyContent: "center", marginBottom: 8 },
  orderProgressDotComplete: { borderColor: COLORS.green, backgroundColor: COLORS.green },
  orderProgressDotActive: { borderColor: COLORS.orange },
  orderProgressCheck: { color: COLORS.muted, fontSize: 11, fontWeight: "800" },
  orderProgressCheckActive: { color: "#fff" },
  orderProgressLabel: { color: COLORS.text, fontSize: 10, fontWeight: "800", textAlign: "center" },
  orderProgressDetail: { color: COLORS.muted, fontSize: 9, marginTop: 3, textAlign: "center" },
  orderDetailLayout: { gap: 12 },
  orderDetailLayoutWide: { flexDirection: "row", alignItems: "flex-start" },
  detailItemsCard: { backgroundColor: COLORS.paper, borderRadius: 15, borderWidth: 1, borderColor: COLORS.line, paddingHorizontal: 16, width: "100%" },
  detailItemsCardWide: { flex: 1 },
  detailSideColumn: { gap: 12, width: "100%" },
  detailSideColumnWide: { width: 330 },
  detailItemImage: { width: 44, height: 44, borderRadius: 9 },
  detailItemPlaceholder: { width: 44, height: 44, borderRadius: 9, backgroundColor: "#f3eddf", alignItems: "center", justifyContent: "center" },
  detailItemPlaceholderText: { color: "#bf8b4e", fontSize: 16 },
  detailItemName: { color: COLORS.text, fontSize: 14, lineHeight: 18, fontWeight: "800" },
  detailItemVariant: { color: COLORS.muted, fontSize: 11, lineHeight: 15, marginTop: 2 },
  detailItemQuantity: { color: COLORS.muted, fontSize: 11, marginHorizontal: 10 },
  detailItemPrice: { minWidth: 58 },
  detailTotals: { borderTopWidth: 1, borderTopColor: COLORS.line, paddingTop: 8, paddingBottom: 10 },
  detailInfoCard: { backgroundColor: COLORS.paper, borderRadius: 15, borderWidth: 1, borderColor: COLORS.line, padding: 15 },
  detailInfoHeader: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  detailInfoIcon: { width: 28, height: 28, borderRadius: 8, backgroundColor: "#f7eee2", alignItems: "center", justifyContent: "center" },
  detailInfoIconText: { color: COLORS.orange, fontSize: 13 },
  detailInfoTitle: { flex: 1, color: COLORS.text, fontSize: 12, fontWeight: "800" },
  detailInfoLink: { color: COLORS.green, fontSize: 10, fontWeight: "800" },
  detailInfoText: { color: COLORS.muted, fontSize: 10, lineHeight: 16 },
  detailUpiNote: { marginTop: 8 },
  detailActionBar: { flexDirection: "row", gap: 8, marginTop: 12 },
  detailActionBarNarrow: { flexDirection: "column" },
  detailActionButton: { flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 9 },
  detailActionSecondary: { backgroundColor: "#fff", borderWidth: 1, borderColor: COLORS.line },
  detailActionText: { color: COLORS.text, fontSize: 11, fontWeight: "700" },
  orderEyebrow: { color: "#a36529", fontSize: 10, fontWeight: "800", letterSpacing: 1.5 },
  detailTitle: { color: COLORS.green, fontSize: 23, fontWeight: "800", marginTop: 3 },
  receiptAddress: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: COLORS.line },
  cancelConfirmation: { backgroundColor: "#fff5f0", borderColor: "#f2d6cc", borderWidth: 1, borderRadius: 12, padding: 13, marginTop: 12 },
  orderLine: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, paddingVertical: 14, borderTopWidth: 1, borderTopColor: COLORS.line },
  orderLineCopy: { flex: 1, minWidth: 0 },
  statusDescription: { color: COLORS.muted, fontSize: 12, lineHeight: 20 },
  proofSelected: { color: COLORS.green, fontSize: 11, marginTop: 8 },
  orderConfirmation: { minHeight: 560, alignItems: "center", justifyContent: "center", alignSelf: "center", width: "100%", maxWidth: 620, paddingHorizontal: 18, paddingVertical: 48 },
  confirmationCheckRing: { width: 138, height: 138, borderRadius: 69, backgroundColor: "#edf7ee", alignItems: "center", justifyContent: "center", marginBottom: 24, borderWidth: 12, borderColor: "#f6faf3" },
  confirmationCheck: { width: 82, height: 82, borderRadius: 41, backgroundColor: COLORS.green, alignItems: "center", justifyContent: "center" },
  confirmationCheckText: { color: "#fff", fontSize: 48, lineHeight: 52, fontWeight: "900" },
  confirmationEyebrow: { color: COLORS.orange, fontSize: 11, fontWeight: "900", letterSpacing: 2, marginBottom: 6 },
  confirmationTitle: { color: COLORS.green, fontSize: 34, lineHeight: 42, fontWeight: "900", textAlign: "center" },
  confirmationSubtitle: { color: COLORS.muted, fontSize: 14, lineHeight: 21, textAlign: "center", marginTop: 8 },
  confirmationOrderId: { minWidth: 210, alignItems: "center", marginTop: 22, borderRadius: 12, borderWidth: 1, borderColor: COLORS.line, backgroundColor: "#fff", paddingVertical: 12 },
  confirmationOrderLabel: { color: COLORS.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
  confirmationOrderNumber: { color: COLORS.text, fontSize: 16, fontWeight: "900", marginTop: 3 },
  confirmationActions: { width: "100%", maxWidth: 360, gap: 9, marginTop: 24 },
  footer: { alignItems: "center", paddingVertical: 26, borderTopWidth: 1, borderTopColor: "#eee9df", backgroundColor: "#f7f2e8" },
  footerBrand: { color: COLORS.green, fontSize: 14, fontWeight: "800" },
  footerText: { color: COLORS.muted, fontSize: 11, marginTop: 5 },
  cartActionBar: { width: "94%", maxWidth: 960, minHeight: 58, alignSelf: "center", marginBottom: 10, borderRadius: 17, backgroundColor: "#19a779", paddingHorizontal: 18, paddingVertical: 14, flexDirection: "row", justifyContent: "space-between", alignItems: "center", shadowColor: "#000", shadowOpacity: 0.14, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4 },
  cartActionLabel: { color: "#fff", fontSize: 15, fontWeight: "700" },
  cartActionLink: { color: "#fff", fontSize: 15, fontWeight: "800" },
  alert: { flexDirection: "row", alignItems: "center", borderRadius: 11, paddingHorizontal: 14, paddingVertical: 11, marginTop: 18, marginBottom: 1 },
  alertError: { backgroundColor: "#fbece7", borderColor: "#f4d8cf", borderWidth: 1 },
  alertSuccess: { backgroundColor: "#edf5e9", borderColor: "#d7e8ce", borderWidth: 1 },
  alertText: { flex: 1, fontSize: 12, lineHeight: 18 },
  alertErrorText: { color: "#984435" },
  alertSuccessText: { color: COLORS.green },
  alertClose: { paddingHorizontal: 5 },
  fullLoading: { flex: 1, alignItems: "center", justifyContent: "center", gap: 13 },
});
