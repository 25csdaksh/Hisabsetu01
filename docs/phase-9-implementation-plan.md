# Phase 9 Implementation Plan — Settings & Preferences

## 1. Repository Audit Findings
- **Existing Models**:
  - `UserModel`: `fullName`, `email`, `normalizedEmail`, `passwordHash`, `isEmailVerified`, `accountStatus` (`active` | `suspended` | `deleted`), `deletedAt`.
  - `UserProfileModel`: already stores `profileImage`, `phoneNumber`, `preferredLanguage` (`en` | `hi` | `gu`), `preferredCurrency`, `timezone` (`Asia/Kolkata`), `theme` (`light` | `dark` | `system`), `dateFormat`, `timeFormat` (`12h` | `24h`), `defaultWalletId`, and `notificationPreferences`. Needs `firstDayOfWeek` (`sunday` | `monday` | `saturday`, default `'monday'`).
  - `EmailOtpModel`: currently supports `purpose: 'verify_email' | 'reset_password'`; extend with `'change_email'` + `pendingEmail` for atomic verified email changes.
  - `SecurityEventModel`: already records login, OTP, password reset, and session events; can be queried directly for recent security activity.
- **Existing APIs Reused**:
  - Sessions: `GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/:id`, `POST /api/v1/auth/logout-all`.
  - Notifications: `GET/PATCH /api/v1/notification-preferences` (delegated from `/api/v1/settings/notifications`).
  - Data Export & Backup: Phase 8 `/api/v1/exports` and `/api/v1/backups`.
- **Web & Mobile**:
  - Web `tailwind.config.js` already sets `darkMode: 'class'`. Adding CSS variables in `styles/index.css` + early `<head>` script in `index.html` enables instant Light/Dark/System switching with zero FOUC.

## 2. Implementation Stages
1. **Shared Packages**: Add `FIRST_DAY_OF_WEEK`, `DATE_FORMATS`, `TIME_FORMATS` to `@hisabsetu/constants`; add `firstDayOfWeek`, `SettingsDTO`, `SecurityEventDTO` to `@hisabsetu/shared`; add `packages/validation/src/settings.ts`.
2. **Backend (`apps/api`)**:
   - Extend `UserProfileModel` (`firstDayOfWeek`) & `EmailOtpModel` (`purpose: 'change_email'`, `pendingEmail`).
   - Implement `settings.service.ts`, `settings.controller.ts`, `settings.routes.ts` mounted at `/api/v1/settings`.
   - Endpoints: `GET /`, `PATCH /profile`, `POST /email-change/request`, `POST /email-change/verify`, `PATCH /appearance`, `PATCH /locale`, `PATCH /currency`, `PATCH /preferences`, `PATCH /notifications`, `POST /change-password`, `GET /security-events`, `POST /deactivate`, `POST /delete-account`.
3. **Web (`apps/web`)**:
   - `ThemeContext` + pre-paint script in `index.html` + dark-mode CSS variables.
   - Simple i18n dictionary (`en`, `hi`, `gu`) for Settings & navigation labels.
   - `SettingsPage.tsx` at `/settings` with all 8 sections + sidebar link.
4. **Mobile (`apps/mobile`)**:
   - `settingsApi.ts` + `app/settings.tsx` + navigation button from Home tab.
5. **Testing & Docs**:
   - Integration tests in `apps/api/tests/settings.integration.test.ts` + 8 documentation files in `docs/`.
