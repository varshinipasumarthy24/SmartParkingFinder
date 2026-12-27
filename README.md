# Smart Parking Finder

A React + Express + MongoDB application for viewing parking-slot availability and managing reservations.

## Project structure

- `client/` — React frontend powered by Vite.
- `server/` — Express API and Mongoose models.
- `server/models/` — Driver, Slot, and Reservation schemas.
- `server/routes/parkingRoutes.js` — parking and reservation API routes.

## Run locally

### 1. Start MongoDB

Make sure MongoDB is running locally, or use your MongoDB connection string.

### 2. Configure the backend

Open `server/` and create a `.env` file. Add your own connection string:

```env
MONGO_URI=mongodb://127.0.0.1:27017/smartparking
```

Do not upload your `.env` file or share its connection string publicly. The repository includes `server/.env.example` as a template.

### 3. Start the backend

```bash
cd server
npm install
npm run dev
```

The API runs at `http://localhost:5000`.

### 4. Start the frontend

Open a second terminal:

```bash
cd client
npm install
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

## Features in this update

- Live slot availability refreshes every 2 seconds.
- Search slots by slot number and filter by availability.
- Reservation countdown with a 15-minute check-in window.
- Reserve, cancel, check-in, and check-out actions.
- Booking history for the entered Driver ID.
- In-app notifications for actions performed in the current browser session.
- Read-only admin overview with total, available, unavailable, active, completed, and total booking counts.
- Existing maximum of two active reservations per driver is retained.

## API routes

- `GET /api/slots`
- `GET /api/reservations/:driverId`
- `GET /api/history/:driverId`
- `GET /api/admin/summary`
- `POST /api/reserve`
- `PATCH /api/cancel/:id`
- `PATCH /api/check-in/:id`
- `PATCH /api/checkout/:id`

## Important deployment note

The admin summary endpoint is currently read-only but does not include login or role-based authorization. It is suitable as a local project dashboard; add proper admin authentication and authorization before deploying the application publicly. In-app notifications are session-only and are not push notifications.
