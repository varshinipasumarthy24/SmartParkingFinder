
const mongoose = require("mongoose");

// Driver details
const driverSchema = new mongoose.Schema({
  driverId: {
    type: String,
    unique: true,
    required: true
  },

  activeCount: {
    type: Number,
    default: 0
  }
});

module.exports = mongoose.model("Driver", driverSchema);

