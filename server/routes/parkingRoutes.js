const express = require("express");

const Slot = require("../models/Slot");
const Driver = require("../models/Driver");
const Reservation = require("../models/Reservation");

const router = express.Router();

// Display all parking slots
router.get("/slots", async (req, res) => {
  try {
    const slots = await Slot.find().sort({ slotNumber: 1 });
    res.json(slots);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Display active reservations for a driver
router.get("/reservations/:driverId", async (req, res) => {
  try {
    const reservations = await Reservation.find({
      driverId: req.params.driverId,
      status: { $in: ["reserved", "checked-in"] }
    }).populate("slotId");

    res.json(reservations);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Reserve a free slot for 12 seconds
router.post("/reserve", async (req, res) => {
  try {
    const { driverId, slotId } = req.body;

    if (!driverId || !slotId) {
      return res.status(400).json({ message: "Driver and slot are required" });
    }

    const slot = await Slot.findOneAndUpdate(
      { _id: slotId, status: "free" },
      { $set: { status: "occupied" } },
      { new: true }
    );

    if (!slot) {
      return res.status(409).json({ message: "Parking slot is not available" });
    }

    // Register a new driver automatically, then enforce the active-reservation limit.
    await Driver.updateOne(
      { driverId },
      { $setOnInsert: { activeCount: 0 } },
      { upsert: true }
    );

    const driver = await Driver.findOneAndUpdate(
      { driverId, activeCount: { $lt: 2 } },
      { $inc: { activeCount: 1 } },
      { new: true }
    );

    if (!driver) {
      await Slot.updateOne({ _id: slotId, status: "occupied" }, { $set: { status: "free" } });
      return res.status(400).json({ message: "Maximum 2 active reservations allowed" });
    }

    try {
      const reservation = await Reservation.create({
        driverId,
        slotId,
        status: "reserved",
        expiresAt: new Date(Date.now() + 30 * 1000)
      });

      return res.status(201).json({
        message: "Slot reserved. Please check in within 12 seconds.",
        reservation
      });
    } catch (error) {
      await Slot.updateOne({ _id: slotId }, { $set: { status: "free" } });
      await Driver.updateOne({ driverId }, { $inc: { activeCount: -1 } });
      throw error;
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Cancel a reservation
router.patch("/cancel/:id", async (req, res) => {
  try {
    const { driverId } = req.body;

    const reservation = await Reservation.findOneAndUpdate(
      { _id: req.params.id, driverId, status: "reserved" },
      { $set: { status: "cancelled" } },
      { new: true }
    );

    if (!reservation) {
      return res.status(400).json({ message: "Active reservation not found" });
    }

    await Slot.updateOne({ _id: reservation.slotId }, { $set: { status: "free" } });
    await Driver.updateOne({ driverId }, { $inc: { activeCount: -1 } });

    res.json({ message: "Reservation cancelled successfully" });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Driver check-in before the 12-second reservation expires
router.patch("/check-in/:id", async (req, res) => {
  try {
    const reservation = await Reservation.findOneAndUpdate(
      {
        _id: req.params.id,
        driverId: req.body.driverId,
        status: "reserved",
        expiresAt: { $gt: new Date() }
      },
      { $set: { status: "checked-in", expiresAt: null } },
      { new: true }
    );

    if (!reservation) {
      return res.status(400).json({ message: "Reservation expired or already checked in" });
    }

    res.json({ message: "Check-in successful. Your slot is now occupied." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Complete parking and release the slot
router.patch("/checkout/:id", async (req, res) => {
  try {
    const { driverId } = req.body;

    const reservation = await Reservation.findOneAndUpdate(
      { _id: req.params.id, driverId, status: "checked-in" },
      { $set: { status: "completed" } },
      { new: true }
    );

    if (!reservation) {
      return res.status(400).json({ message: "Checked-in reservation not found" });
    }

    await Slot.updateOne({ _id: reservation.slotId }, { $set: { status: "free" } });
    await Driver.updateOne({ driverId }, { $inc: { activeCount: -1 } });

    res.json({ message: "Checkout successful. Slot is now free." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
