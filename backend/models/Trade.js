const mongoose = require('mongoose');

const tradeSchema = new mongoose.Schema({
  username: { type: String, index: true },
  address: { type: String, required: true, index: true },
  symbol: { type: String, required: true },
  side: { type: String, enum: ['BUY','SELL'], required: true },
  quantity: { type: Number, required: true },
  price: { type: Number, required: true },
  amount: { type: Number, required: true }, // negative for BUY, positive for SELL
  investment: { type: Number, required: true },
  time: { type: Date, default: Date.now }
}, { timestamps: true });

module.exports = mongoose.model('Trade', tradeSchema);
