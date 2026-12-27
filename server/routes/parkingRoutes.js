const express = require("express");

const Slot = require("../models/Slot");
const Driver = require("../models/Driver");
const Reservation = require("../models/Reservation");

const router = express.Router();

// Display all parking slots.
router.get("/slots", async (req, res) => {
  try {
    const slots = await Slot.find().sort({ slotNumber: 1 });
    res.json(slots);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Active reservations for one driver.
router.get("/reservations/:driverId", async (req, res) => {
  try {
    const reservations = await Reservation.find({
      driverId: req.params.driverId,
      status: { $in: ["reserved", "checked-in"] }
    }).populate("slotId").sort({ reservedAt: -1 });
    res.json(reservations);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Complete booking history for one driver.
router.get("/history/:driverId", async (req, res) => {
  try {
    const history = await Reservation.find({ driverId: req.params.driverId })
      .populate("slotId")
      .sort({ reservedAt: -1 });
    res.json(history);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Read-only admin overview. Add authentication before exposing this endpoint publicly.
router.get("/admin/summary", async (req, res) => {
  try {
    const [totalSlots, freeSlots, activeReservations, completedReservations, totalReservations] =
      await Promise.all([
        Slot.countDocuments(),
        Slot.countDocuments({ status: "free" }),
        Reservation.countDocuments({ status: { $in: ["reserved", "checked-in"] } }),
        Reservation.countDocuments({ status: "completed" }),
        Reservation.countDocuments()
      ]);

    res.json({
      totalSlots,
      freeSlots,
      unavailableSlots: totalSlots - freeSlots,
      activeReservations,
      completedReservations,
      totalReservations
    });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Reserve a free slot. The conditional update prevents two drivers reserving the same slot.
router.post("/reserve", async (req, res) => {
  try {
    const { driverId, slotId } = req.body;
    if (!driverId?.trim() || !slotId) {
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
      const expiresAt = new Date(Date.now() + 15 * 60 * 1000);
      const reservation = await Reservation.create({ driverId, slotId, status: "reserved", expiresAt });
      return res.status(201).json({
        message: "Slot reserved. Please check in within 15 minutes.",
        reservation
      });
    } catch (error) {
      await Slot.updateOne({ _id: slotId }, { $set: { status: "free" } });
      await Driver.updateOne({ driverId, activeCount: { $gt: 0 } }, { $inc: { activeCount: -1 } });
      throw error;
    }
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Cancel a reservation that is still waiting for check-in.
router.patch("/cancel/:id", async (req, res) => {
  try {
    const { driverId } = req.body;
    const reservation = await Reservation.findOneAndUpdate(
      { _id: req.params.id, driverId, status: "reserved" },
      { $set: { status: "cancelled", expiresAt: null } },
      { new: true }
    );

    if (!reservation) {
      return res.status(400).json({ message: "Active reservation not found or already checked in" });
    }

    await Slot.updateOne({ _id: reservation.slotId }, { $set: { status: "free" } });
    await Driver.updateOne({ driverId, activeCount: { $gt: 0 } }, { $inc: { activeCount: -1 } });
    res.json({ message: "Reservation cancelled successfully. Slot is available again." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Confirm arrival before the 15-minute reservation deadline.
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
    res.json({ message: "Check-in successful. Your parking session has started." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

// Finish parking and release the slot.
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
    await Driver.updateOne({ driverId, activeCount: { $gt: 0 } }, { $inc: { activeCount: -1 } });
    res.json({ message: "Checkout successful. Slot is now available." });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
