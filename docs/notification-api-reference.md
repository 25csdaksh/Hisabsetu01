# HisabSetu — Notification & Reminder API Reference

All endpoints require `Authorization: Bearer <accessToken>`.

## Notifications (`/api/v1/notifications`)
- `GET /` (`?page=&limit=&type=&unreadOnly=`), `GET /unread-count`, `PATCH /read-all`, `PATCH /:notificationId/read`, `DELETE /read`, `DELETE /:notificationId`.

## Devices (`/api/v1/devices`)
- `POST /push-token`, `GET /`, `DELETE /:deviceId`.

## Reminders (`/api/v1/reminders`)
- `POST /`, `GET /`, `GET /:reminderId`, `PATCH /:reminderId`, `POST /:reminderId/cancel`, `POST /:reminderId/complete`, `DELETE /:reminderId`.

## Preferences (`/api/v1/notification-preferences`)
- `GET /`, `PATCH /`.
