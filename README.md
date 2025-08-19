# Hotel Booking App (Angular 20)

Interactive hotel room reservation system implementing the assessment rules. No backend is required; data persists in the browser via `localStorage`.

## Quick start

```bash
cd hotel-booking-app
npm install
npm start
# open http://localhost:4200
```

## Features

- Visual grid for 10 floors (F1–F10), 97 rooms total (10 per floor except F10 has 7)
- Book up to 5 rooms per request
- Priority rules:
  - Prefer same-floor allocations with minimal horizontal span
  - If needed, span across floors minimizing horizontal span sum + vertical time (2 min per floor)
  - Tie‑breakers: choose groups closest to the stairs (leftmost indices)
- Random occupancy and Reset buttons
- Newly booked rooms highlighted with a green outline
- Travel time shown after each booking
- Persistence via `localStorage` (`hotel-booking-rooms`)

## How it works

- `src/app/services/booking.service.ts` holds all state:
  - Generates 97 rooms on first load
  - Saves/loads from `localStorage`
  - Implements booking algorithm and travel time computation
- `src/app/components/booking/booking.component.*` renders the controls and the building grid

## Commands

- Dev server: `npm start` → `http://localhost:4200`
- Build: `npm run build` (artifacts in `dist/`)

## Environment

- `src/environments/environment.development.ts` and `environment.ts` exist but `apiBase` is empty since no backend is used.

## Notes on the booking algorithm

1. Try each floor for a k‑room consecutive block with minimal span.
2. If not found, compute cross‑floor combinations to minimize:  
   `horizontal_span_sum + 2 * (maxFloor - minFloor)`.
3. Fallback: if an edge case prevents a combination, greedily pick earliest free rooms across lowest floors so a booking always succeeds when enough rooms are free.

## Troubleshooting

- If the grid looks empty, click Reset to repopulate, or clear site data for the origin to reset stored state.
- If you previously ran a JSON server, it is no longer used.

