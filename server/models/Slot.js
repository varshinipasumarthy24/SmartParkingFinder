
const mongoose = require("mongoose");

// Parking slot details
const slotSchema = new mongoose.Schema({
  slotNumber: {
    type: String,
    required: true,
    unique: true
  },

  status: {
    type: String,
    enum: ["free", "occupied"],
    default: "free"
  }
});

module.exports = mongoose.model("Slot", slotSchema);
