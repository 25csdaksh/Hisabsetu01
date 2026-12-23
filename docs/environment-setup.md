# HisabSetu — Environment Setup Guide

1. Copy `.env.example` to `.env` at the repository root:
   ```bash
   cp .env.example .env
   ```
2. Configure **MongoDB**:
   - Local: `MONGODB_URI=mongodb://localhost:27017/hisabsetu`
   - Atlas: `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/hisabsetu`
3. Configure **JWT Secrets** (minimum 16 characters; required non-default in production):
   - `JWT_ACCESS_SECRET`
   - `JWT_REFRESH_SECRET`
   - `JWT_ISSUER=hisabsetu-api`
   - `JWT_AUDIENCE=hisabsetu-clients`
4. Configure **Brevo**:
   - `BREVO_API_KEY` — Brevo v3 Transactional Email API key
   - `BREVO_SENDER_EMAIL` — Verified sender email in Brevo
   - `BREVO_SENDER_NAME=HisabSetu`
5. Configure **Web & Mobile**:
   - Web optional env (`apps/web/.env`): `VITE_API_BASE_URL=http://localhost:5000/api/v1`
   - Mobile optional env (`apps/mobile/.env`): `EXPO_PUBLIC_API_BASE_URL=http://<LAN-IP>:5000/api/v1` (use machine LAN IP for physical devices).
