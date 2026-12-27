
require("dotenv").config();

const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

const Slot = require("./models/Slot");
const Driver = require("./models/Driver");
const parkingRoutes = require("./routes/parkingRoutes");

const app = express();

app.use(cors());
app.use(express.json());

// API routes
app.use("/api", parkingRoutes);

const PORT = process.env.PORT || 5000;

// Initialize parking slots and demo driver
async function initializeDatabase() {
  await Driver.updateOne(
    { driverId: "driver-1" },
    {
      $setOnInsert: { activeCount: 0 }
    },
    { upsert: true }
  );

  for (let i = 1; i <= 12; i++) {
    await Slot.updateOne(
      { slotNumber: `P${i}` },
      {
        $setOnInsert: { status: "free" }
      },
      { upsert: true }
    );
  }

  console.log("Parking slots and demo driver initialized.");
}

// Start server
async function startServer() {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is missing from environment variables.");
    }

    // Connect to MongoDB Atlas
    await mongoose.connect(process.env.MONGO_URI);

    console.log("MongoDB connected successfully.");

    // Initialize database
    await initializeDatabase();

    // Start Express server
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });

    // Check expired reservations every second
    setInterval(() => {
      parkingRoutes.sweepExpiredReservations();
    }, 1000);

    // Check expired reservations immediately
    parkingRoutes.sweepExpiredReservations();

  } catch (error) {
    console.error("Server startup error:", error.message);
    process.exit(1);
  }
}

startServer();
