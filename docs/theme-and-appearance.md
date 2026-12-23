# Theme & Appearance

## Supported Modes
- `light`
- `dark`
- `system` (tracks `prefers-color-scheme: dark`)

## Web Zero-FOUC Implementation
- `apps/web/index.html` runs a synchronous inline `<head>` script reading `localStorage.getItem('hisabsetu_theme')` before first paint and toggling `.dark` on `<html>`.
- `apps/web/src/styles/index.css` and `apps/web/tailwind.config.js` map `surface`, `background`, `ink`, and `ink-muted` to CSS variables while preserving HisabSetu green (`#065F46`).
- `AuthContext` and `SettingsPage` synchronize the persisted MongoDB `user.theme` via `applyThemePreference`.
