# SFH_Bites

A catchy food brand for ordering and discovering dishes.

Customer-facing Surya Food Hub ordering app built with Expo and React Native for Android, iOS, and Expo Web.

## Requirements

- Node.js 20 or newer and npm
- A reachable Surya Food Hub API
- Set `EXPO_PUBLIC_API_URL` to the API origin (without a trailing slash) before starting Expo.

For local development, create a `.env` file in this directory:

```env
EXPO_PUBLIC_API_URL=https://your-api-host
```

Expo inlines `EXPO_PUBLIC_*` values into the client bundle. Do not put secrets in this variable. Restart Expo after changing it.

## Run locally

```sh
npm install
npm run start
```

Then use the Expo terminal shortcuts to open Android/iOS, or run a platform directly:

```sh
npm run android
npm run ios
npm run web
```

iOS simulator/device builds require macOS and Xcode. Native local builds can also be started with `npx expo run:android` or `npx expo run:ios` when the relevant toolchain is installed.

## Build and verify

```sh
npm run typecheck
npm run web:build
```

`web:build` exports the web app to `dist/`. For store-ready native builds, configure EAS Build and use `eas build --platform android` or `eas build --platform ios`.

## App capabilities

- Menu browsing, category filters, and search
- Cart, fee summary, pickup/delivery checkout, and available payment methods
- Customer registration/login (email or phone), profile, and saved addresses with current-location coordinates
- Order history, order status/details, cancellation, and optional UPI payment-proof upload

The app communicates only with the customer/auth API routes through the typed client in `src/api.ts`. Authentication tokens use Expo SecureStore on native and AsyncStorage on web. UPI payments remain pending until the restaurant confirms them.
