const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");
require("dotenv").config();

const Slot = require("./models/Slot");
const Driver = require("./models/Driver");
const Reservation = require("./models/Reservation");
const parkingRoutes = require("./routes/parkingRoutes");

const app = express();

app.use(cors());
app.use(express.json());
app.use("/api", parkingRoutes);

mongoose.connect(process.env.MONGO_URI)
  .then(async () => {
    console.log("MongoDB connected successfully");

    await Driver.updateOne(
      { driverId: "demo-driver" },
      { $setOnInsert: { activeCount: 0 } },
      { upsert: true }
    );

    for (let i = 1; i <= 12; i++) {
      await Slot.updateOne(
        { slotNumber: `P${i}` },
        { $setOnInsert: { status: "free" } },
        { upsert: true }
      );
    }

    console.log("Parking slots created");

    // Release reservations when the 15-minute check-in window has passed.
    setInterval(async () => {
      try {
        const expired = await Reservation.find({
          status: "reserved",
          expiresAt: { $lte: new Date() }
        }).select("_id slotId driverId");

        for (const item of expired) {
          const reservation = await Reservation.findOneAndUpdate(
            {
              _id: item._id,
              status: "reserved",
              expiresAt: { $lte: new Date() }
            },
            { $set: { status: "expired" } },
            { new: true }
          );

          // Only release the slot if this reservation was successfully expired.
          if (reservation) {
            await Slot.updateOne(
              { _id: reservation.slotId },
              { $set: { status: "free" } }
            );
            await Driver.updateOne(
              { driverId: reservation.driverId, activeCount: { $gt: 0 } },
              { $inc: { activeCount: -1 } }
            );
            console.log(`Reservation ${reservation._id} expired; slot released.`);
          }
        }
      } catch (error) {
        console.log("Expiry error:", error.message);
      }
    }, 1000);

    app.listen(5000, () => {
      console.log("Server running on http://localhost:5000");
    });
  })
  .catch(error => {
    console.log("MongoDB connection error:", error.message);
  });
