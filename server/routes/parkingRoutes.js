
const express = require("express");
const mongoose = require("mongoose");

const Slot = require("../models/Slot");
const Driver = require("../models/Driver");
const Reservation = require("../models/Reservation");

const router = express.Router();

const ACTIVE_STATUSES = ["reserved", "checked-in"];

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function runTransaction(callback) {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(
      async () => {
        result = await callback(session);
      },
      {
        readPreference: "primary",
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" }
      }
    );

    return result;
  } finally {
    await session.endSession();
  }
}

function sendError(res, error) {
  console.error(error);

  const status = error.status || 500;

  res.status(status).json({
    success: false,
    message:
      status === 500
        ? "Server error. Please try again."
        : error.message
  });
}

function requireDriverId(driverId) {
  if (
    typeof driverId !== "string" ||
    !driverId.trim()
  ) {
    throw new ApiError(400, "Valid driverId is required.");
  }

  return driverId.trim();
}

// GET ALL PARKING SLOTS
router.get("/slots", async (req, res) => {
  try {
    const slots = await Slot.find().sort({ slotNumber: 1 });

    res.json(slots);
  } catch (error) {
    sendError(res, error);
  }
});

// GET ACTIVE RESERVATIONS FOR A DRIVER
router.get("/reservations/:driverId", async (req, res) => {
  try {
    const driverId = requireDriverId(req.params.driverId);

    const reservations = await Reservation.find({
      driverId,
      status: { $in: ACTIVE_STATUSES }
    })
      .populate("slotId")
      .sort({ reservedAt: -1 });

    res.json(reservations);
  } catch (error) {
    sendError(res, error);
  }
});

// GET RESERVATION HISTORY
router.get("/history/:driverId", async (req, res) => {
  try {
    const driverId = requireDriverId(req.params.driverId);

    const history = await Reservation.find({
      driverId,
      status: {
        $in: ["cancelled", "expired", "completed"]
      }
    })
      .populate("slotId")
      .sort({ reservedAt: -1 });

    res.json(history);
  } catch (error) {
    sendError(res, error);
  }
});

// ADMIN SUMMARY
router.get("/admin/summary", async (req, res) => {
  try {
    const [
      totalSlots,
      freeSlots,
      occupiedSlots,
      activeReservations,
      totalDrivers
    ] = await Promise.all([
      Slot.countDocuments(),
      Slot.countDocuments({ status: "free" }),
      Slot.countDocuments({ status: "occupied" }),
      Reservation.countDocuments({
        status: { $in: ACTIVE_STATUSES }
      }),
      Driver.countDocuments()
    ]);

    res.json({
      totalSlots,
      freeSlots,
      occupiedSlots,
      activeReservations,
      totalDrivers
    });
  } catch (error) {
    sendError(res, error);
  }
});

// RESERVE A PARKING SLOT
router.post("/reserve", async (req, res) => {
  try {
    const driverId = requireDriverId(req.body.driverId);
    const { slotId } = req.body;

    if (!mongoose.isValidObjectId(slotId)) {
      throw new ApiError(400, "Invalid slotId.");
    }

    const reservation = await runTransaction(async (session) => {
      // Ensure the driver exists without resetting an existing count.
      await Driver.updateOne(
        { driverId },
        {
          $setOnInsert: { activeCount: 0 }
        },
        {
          upsert: true,
          session
        }
      );

      // Reserve the slot only if it is currently free.
      const slot = await Slot.findOneAndUpdate(
        {
          _id: slotId,
          status: "free"
        },
        {
          $set: { status: "occupied" }
        },
        {
          new: true,
          session
        }
      );

      if (!slot) {
        throw new ApiError(
          409,
          "This parking slot is no longer available."
        );
      }

      // Enforce a maximum of two active reservations.
      const driverUpdate = await Driver.updateOne(
        {
          driverId,
          activeCount: { $lt: 2 }
        },
        {
          $inc: { activeCount: 1 }
        },
        { session }
      );

      if (driverUpdate.modifiedCount !== 1) {
        throw new ApiError(
          409,
          "Maximum of 2 active reservations allowed."
        );
      }

      // Create the reservation in the same transaction.
      const created = await Reservation.create(
        [
          {
            driverId,
            slotId: slot._id,
            status: "reserved",
            reservedAt: new Date(),
            expiresAt: new Date(Date.now() + 15 * 60 * 1000)
          }
        ],
        { session }
      );

      return created[0];
    });

    res.status(201).json({
      success: true,
      message: "Parking slot reserved successfully.",
      reservation
    });
  } catch (error) {
    sendError(res, error);
  }
});

// CANCEL A RESERVATION
router.patch("/cancel/:id", async (req, res) => {
  try {
    const driverId = requireDriverId(req.body.driverId);
    const reservationId = req.params.id;

    if (!mongoose.isValidObjectId(reservationId)) {
      throw new ApiError(400, "Invalid reservation ID.");
    }

    const result = await runTransaction(async (session) => {
      const reservation = await Reservation.findOneAndUpdate(
        {
          _id: reservationId,
          driverId,
          status: "reserved"
        },
        {
          $set: {
            status: "cancelled",
            expiresAt: null
          }
        },
        {
          new: true,
          session
        }
      );

      if (!reservation) {
        throw new ApiError(
          409,
          "Reservation cannot be cancelled."
        );
      }

      const slotUpdate = await Slot.updateOne(
        {
          _id: reservation.slotId,
          status: "occupied"
        },
        {
          $set: { status: "free" }
        },
        { session }
      );

      const driverUpdate = await Driver.updateOne(
        {
          driverId,
          activeCount: { $gt: 0 }
        },
        {
          $inc: { activeCount: -1 }
        },
        { session }
      );

      if (
        slotUpdate.modifiedCount !== 1 ||
        driverUpdate.modifiedCount !== 1
      ) {
        throw new Error("Reservation data consistency error.");
      }

      return reservation;
    });

    res.json({
      success: true,
      message: "Reservation cancelled successfully.",
      reservation: result
    });
  } catch (error) {
    sendError(res, error);
  }
});

// CHECK IN
router.patch("/check-in/:id", async (req, res) => {
  try {
    const driverId = requireDriverId(req.body.driverId);
    const reservationId = req.params.id;

    if (!mongoose.isValidObjectId(reservationId)) {
      throw new ApiError(400, "Invalid reservation ID.");
    }

    const reservation = await runTransaction(async (session) => {
      const updated = await Reservation.findOneAndUpdate(
        {
          _id: reservationId,
          driverId,
          status: "reserved",
          expiresAt: { $gt: new Date() }
        },
        {
          $set: {
            status: "checked-in",
            expiresAt: null
          }
        },
        {
          new: true,
          session
        }
      );

      if (!updated) {
        throw new ApiError(
          409,
          "Reservation has expired or cannot be checked in."
        );
      }

      return updated;
    });

    res.json({
      success: true,
      message: "Check-in successful.",
      reservation
    });
  } catch (error) {
    sendError(res, error);
  }
});

// CHECKOUT
router.patch("/checkout/:id", async (req, res) => {
  try {
    const driverId = requireDriverId(req.body.driverId);
    const reservationId = req.params.id;

    if (!mongoose.isValidObjectId(reservationId)) {
      throw new ApiError(400, "Invalid reservation ID.");
    }

    const reservation = await runTransaction(async (session) => {
      const updated = await Reservation.findOneAndUpdate(
        {
          _id: reservationId,
          driverId,
          status: "checked-in"
        },
        {
          $set: { status: "completed" }
        },
        {
          new: true,
          session
        }
      );

      if (!updated) {
        throw new ApiError(
          409,
          "Reservation cannot be checked out."
        );
      }

      const slotUpdate = await Slot.updateOne(
        {
          _id: updated.slotId,
          status: "occupied"
        },
        {
          $set: { status: "free" }
        },
        { session }
      );

      const driverUpdate = await Driver.updateOne(
        {
          driverId,
          activeCount: { $gt: 0 }
        },
        {
          $inc: { activeCount: -1 }
        },
        { session }
      );

      if (
        slotUpdate.modifiedCount !== 1 ||
        driverUpdate.modifiedCount !== 1
      ) {
        throw new Error("Reservation data consistency error.");
      }

      return updated;
    });

    res.json({
      success: true,
      message: "Checkout successful.",
      reservation
    });
  } catch (error) {
    sendError(res, error);
  }
});

// EXPIRE UNCHECKED-IN RESERVATIONS
let expiryRunning = false;

async function sweepExpiredReservations() {
  if (expiryRunning) return;

  expiryRunning = true;

  try {
    const expiredItems = await Reservation.find({
      status: "reserved",
      expiresAt: { $lte: new Date() }
    }).select("_id");

    for (const item of expiredItems) {
      try {
        await runTransaction(async (session) => {
          const reservation = await Reservation.findOneAndUpdate(
            {
              _id: item._id,
              status: "reserved",
              expiresAt: { $lte: new Date() }
            },
            {
              $set: {
                status: "expired",
                expiresAt: null
              }
            },
            {
              new: true,
              session
            }
          );

          // Another operation may already have cancelled,
          // checked in, or expired this reservation.
          if (!reservation) return;

          const slotUpdate = await Slot.updateOne(
            {
              _id: reservation.slotId,
              status: "occupied"
            },
            {
              $set: { status: "free" }
            },
            { session }
          );

          const driverUpdate = await Driver.updateOne(
            {
              driverId: reservation.driverId,
              activeCount: { $gt: 0 }
            },
            {
              $inc: { activeCount: -1 }
            },
            { session }
          );

          if (
            slotUpdate.modifiedCount !== 1 ||
            driverUpdate.modifiedCount !== 1
          ) {
            throw new Error(
              `Expiry consistency error for reservation ${item._id}`
            );
          }
        });
      } catch (error) {
        console.error(
          `Could not expire reservation ${item._id}:`,
          error.message
        );
      }
    }
  } catch (error) {
    console.error("Reservation expiry error:", error);
  } finally {
    expiryRunning = false;
  }
}

router.sweepExpiredReservations = sweepExpiredReservations;

module.exports = router;
