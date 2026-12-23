# Localization & Region

## Supported Languages
- `en` — English
- `hi` — हिन्दी (Hindi)
- `gu` — ગુજરાતી (Gujarati)

## Regional Settings
- **Timezone**: Validated IANA identifier (default `Asia/Kolkata`) via `validateTimeZone`.
- **Date Format**: `DD/MM/YYYY` | `MM/DD/YYYY` | `YYYY-MM-DD`.
- **Time Format**: `12h` | `24h`.
- **First Day of Week**: `sunday` | `monday` | `saturday`.

## Timestamp Integrity
Changing `timezone`, `dateFormat`, or `timeFormat` updates display preferences only and **never mutates** historical transaction timestamps in MongoDB.
