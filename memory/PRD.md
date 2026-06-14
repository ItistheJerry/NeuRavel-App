# NeuralRail — Product Requirements (MVP)

## Vision
A high-contrast transit booking & analytics platform inspired by the Stitch.com "Neural Rail" design. Books trains, flights, cabs, lounges, and passes. Earns credits, supports station-hygiene donations, and includes an agentic AI assistant (Claude Sonnet 4.6).

## Themes
- **Dark Neon (default)**: slate `#0F172A`, thin glowing borders in teal `#2DD4BF`, purple `#A855F7`, blue `#3B82F6`.
- **Light Brutalist**: warm cream `#FFFBF0`, thin black outlines, Times New Roman font.
- Toggle via sun/moon icon in Hub header & Login.

## Features (delivered)
1. Auth — JWT with bcrypt. Captures Full Name, Email, Phone, Aadhar (12 digits, stored, returned masked as XXXX XXXX ####). Token stored in `expo-secure-store` (native) / `localStorage` (web).
2. Hub Dashboard — live alerts, credits balance, tier, active pass QR placeholder, quick book (Train/Flight/Cab), terminal arrivals.
3. Booking — Trains, Flights, Cabs, Lounges, Passes. 30-min hold timer. Cancel = 50% credit refund. Earn 1 CR per ₹10 spent. Seeded catalog (16 items).
4. AI Assistant — Streaming Claude Sonnet 4.6 chat via Emergent LLM key. Session-scoped, persisted in MongoDB.
5. Rewards & Donations — 4 rewards (lounge, food, priority seat, ticket discount). Station Hygiene donation with personal + network progress.

## Stack
- Backend: FastAPI + Motor (MongoDB) + emergentintegrations (Claude)
- Frontend: Expo SDK 54, Expo Router, react-native-safe-area-context
- All API routes prefixed with `/api`

## Mocked / Not implemented
- Real PNR / flight / cab providers — MOCKED via seeded catalog
- Push notifications — not implemented
- Real Aadhar/UIDAI verification — only format validation
- Stripe/Razorpay payments — MOCKED (credits + ₹ balance display only)
