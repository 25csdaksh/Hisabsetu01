# HisabSetu — Email Notification System

- Reuses Phase 2 Brevo transactional API (`emailService` in `apps/api/src/services/email.service.ts`) with branded HTML + plain-text templates.
- Respects `notificationPreferences.emailEnabled`, while security-critical alerts (OTP verification, password reset, security alerts) remain enabled.
