
const mongoose = require("mongoose");

// Reservation details
const reservationSchema = new mongoose.Schema({

  driverId: {
    type: String,
    required: true
  },

  slotId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Slot",
    required: true
  },

  status: {
    type: String,
    enum: [
      "reserved",
      "checked-in",
      "cancelled",
      "expired",
      "completed"
    ],
    default: "reserved"
  },

  reservedAt: {
    type: Date,
    default: Date.now
  },

  expiresAt: {
    type: Date
  }

});

module.exports = mongoose.model("Reservation", reservationSchema);
