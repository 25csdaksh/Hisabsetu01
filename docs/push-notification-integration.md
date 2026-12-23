# HisabSetu — Push Notification Integration

- **Mobile (`apps/mobile/services/pushNotifications.ts`)**: Uses `expo-notifications` to request permissions, fetch Expo Push Token, register via `POST /api/v1/devices/push-token`, configure foreground display, and navigate to `/notifications` on tap.
- **Backend (`apps/api/src/services/push.service.ts`)**: Stores tokens in `device_tokens`, sends pushes via Expo Push API (`https://exp.host/--/api/v2/push/send`), and automatically marks `DeviceNotRegistered` tokens as `invalid`.
