# HisabSetu — Notification Event System

- **Authentication & Security**: `security_alert` on password reset completion (always delivered, bypasses quiet hours and category toggles).
- **Group Management & Expenses**: `group_invitation` on member invite; `group_expense_added` to group participants (excluding creator).
- **Receipt Scanner**: `receipt_processed` and `receipt_failed` after OCR execution.
- **Reminders**: `reminder_due` emitted when persistent `NotificationJob` executes.
All event dispatches are non-blocking (`void ... .catch(...)`) and idempotent.
