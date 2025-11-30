const mongoose = require('mongoose');

const challengeSchema = new mongoose.Schema({
  username: { type: String, required: true, index: true },
  address: { type: String, required: true },
  tier: { type: Number, default: 1 },
  status: { type: String, enum: ['active', 'expired', 'completed', 'failed', 'trashed'], default: 'active' },
  startedAt: { type: Date, default: Date.now },
  expiredAt: { type: Date },
  completedAt: { type: Date },
  summaryAccount: { type: String },
  totalLossPercent: { type: Number, default: 0 },
  finalValue: { type: Number },
  initialValue: { type: Number, default: 10000 },
  profitLoss: { type: Number },
  pointsAwarded: { type: Number, default: 0 },
  accountsUsed: { type: Number, default: 1 },
  maxAccounts: { type: Number, default: 3 },
  accountHistory: [{
    accountIndex: Number,
    address: String,
    initialValue: Number,
    finalValue: Number,
    profitLoss: Number,
    deactivatedAt: Date,
    tradesCount: Number
  }]
}, { timestamps: true });

module.exports = mongoose.model('Challenge', challengeSchema);
