# HisabSetu — Notification Architecture

- **In-App Notification Center (`notifications`)**: Paginated, user-scoped notifications with 90-day TTL (`expiresAt`), `idempotencyKey` partial unique index, read/unread state, and `actionUrl` deep links.
- **Event Dispatcher (`notificationService.notifyUser`)**: Evaluates user category preferences, quiet hours (in user IANA timezone), and security-critical bypass rules before persisting and dispatching push/email channels.
