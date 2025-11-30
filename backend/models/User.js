const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  username: { type: String, required: true, unique: true, index: true },
  email: { type: String, required: true, unique: true, index: true },
  passwordHash: { type: String, required: true },
  address: { type: String, required: true },
  points: { type: Number, default: 0 },
  accountHistory: [{
    initialValue: { type: Number, required: true },
    finalValue: { type: Number, required: true },
    profitLoss: { type: Number, required: true },
    profitLossPercent: { type: Number, required: true },
    deactivatedAt: { type: Date, required: true },
    tradesCount: { type: Number, default: 0 },
    positionsSnapshot: { type: mongoose.Schema.Types.Mixed },
    reason: { type: String, default: '10% loss threshold' }
  }]
}, { timestamps: true });

module.exports = mongoose.model('User', userSchema);
