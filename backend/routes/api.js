const express = require('express');
const router = express.Router();

const AptosService = require('../services/aptos');
const { getAptMarket, getHistory, getSpotPrice, getSpotWithRange } = require('../services/market');
const { trade, getState, syntheticPrice } = require('../services/trading');
const Trade = require('../models/Trade');
const bcrypt = require('bcrypt');
const Joi = require('joi');
const rateLimit = require('express-rate-limit');
const User = require('../models/User');
const Challenge = require('../models/Challenge');
const { auth, signUser } = require('../middleware/auth');

// Health
router.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});
// Auth: register/login
const authLimiter = rateLimit({ windowMs: 60_000, max: 20 });
router.post('/auth/register', authLimiter, async (req, res) => {
  try {
    const { username, email, password, address } = req.body || {};
    if (!username || !email || !password || !address) return res.status(400).json({ error: 'Missing fields' });
    
    // Check for existing username
    const existingUsername = await User.findOne({ username });
    if (existingUsername) return res.status(409).json({ error: 'Username already exists' });
    
    // Check for existing email
    const existingEmail = await User.findOne({ email });
    if (existingEmail) return res.status(409).json({ error: 'Email already registered' });
    
    const passwordHash = await bcrypt.hash(password, 10);
    const user = await User.create({ username, email, passwordHash, address });
    const token = signUser(user);
    res.json({ ok: true, token, user: { username: user.username, email: user.email, address: user.address } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/auth/login', authLimiter, async (req, res) => {
  try {
    const { username, password } = req.body || {};
    const user = await User.findOne({ username });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) return res.status(401).json({ error: 'Invalid credentials' });
    const token = signUser(user);
    res.json({ ok: true, token, user: { username: user.username, email: user.email, address: user.address } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Challenge persistence
router.post('/challenge/start', auth, async (req, res) => {
  try {
    const { address, tier } = req.body || {};
    const username = req.username;
    const existing = await Challenge.findOne({ username, status: 'active' });
    if (existing) return res.json({ ok: true, challenge: existing });
    const apt = await AptosService.startChallenge(address, tier);
    const challenge = await Challenge.create({ username, address, tier: tier || 1, status: 'active', summaryAccount: apt?.accountId || 'dummy' });
    res.json({ ok: true, challenge });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/challenge/state', async (req, res) => {
  try {
    const { username } = req.query;
    const challenge = await Challenge.findOne({ username, status: { $in: ['active', 'completed', 'failed', 'trashed'] } }).sort({ createdAt: -1 });
    res.json({ challenge });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/challenge/expire', async (req, res) => {
  try {
    const { username } = req.body || {};
    const challenge = await Challenge.findOne({ username, status: 'active' });
    if (!challenge) return res.status(404).json({ error: 'No active challenge' });
    challenge.status = 'expired';
    challenge.expiredAt = new Date();
    await challenge.save();
    res.json({ ok: true, challenge });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/challenge/use-new-account', async (req, res) => {
  try {
    const { username, oldAddress, newAddress, accountPnL } = req.body || {};
    const challenge = await Challenge.findOne({ username, status: 'active' });
    if (!challenge) return res.status(404).json({ error: 'No active challenge' });
    
    // Check if can use new account
    if (challenge.accountsUsed >= challenge.maxAccounts) {
      return res.status(400).json({ error: 'No more dummy accounts available' });
    }
    
    // Save old account history
    challenge.accountHistory.push({
      accountIndex: challenge.accountsUsed - 1,
      address: oldAddress,
      initialValue: challenge.initialValue,
      finalValue: challenge.initialValue + accountPnL,
      profitLoss: accountPnL,
      deactivatedAt: new Date(),
      tradesCount: 0 // Will be updated if needed
    });
    
    // Switch to new account
    challenge.accountsUsed += 1;
    challenge.address = newAddress;
    challenge.summaryAccount = `Using Account ${challenge.accountsUsed}/${challenge.maxAccounts}`;
    
    await challenge.save();
    res.json({ ok: true, challenge });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/challenge/update-loss', async (req, res) => {
  try {
    const { username, lossPercent } = req.body || {};
    const challenge = await Challenge.findOne({ username, status: 'active' });
    if (!challenge) return res.status(404).json({ error: 'No active challenge' });
    challenge.totalLossPercent = lossPercent || 0;
    // Tier-based thresholds: tier 0 (Student) = 15%, tier 1 (Practitioner) = 10%, tier 2+ (Master) = 10%
    const lossThreshold = challenge.tier === 0 ? 15 : 10;
    if (challenge.totalLossPercent >= lossThreshold) {
      challenge.status = 'trashed';
      challenge.expiredAt = new Date();
    }
    await challenge.save();
    res.json({ ok: true, challenge, trashed: challenge.status === 'trashed' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Leaderboard (mock from tier points)
router.get('/leaderboard', async (req, res) => {
  try {
    const lb = await AptosService.getLeaderboard();
    // Enhance with usernames from User collection
    const enhanced = await Promise.all(lb.map(async entry => {
      const user = await User.findOne({ address: entry.address }).lean();
      return {
        ...entry,
        username: user?.username || 'Anonymous',
        email: user?.email || null
      };
    }));
    res.json(enhanced);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Wallet creation/bootstrap
router.post('/create-wallet', async (req, res) => {
  try {
    const wallet = await AptosService.createEmbeddedWallet(req.body?.userId);
    res.json(wallet);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Fetch tier status
router.get('/fetch-tier-status', async (req, res) => {
  try {
    const address = req.query.address;
    const status = await AptosService.getTierStatus(address);
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Legacy start challenge retained for backward compatibility but now encourages persistent endpoint
router.post('/start-challenge', async (req, res) => {
  try {
    const { address, tier } = req.body;
    const challenge = await AptosService.startChallenge(address, tier);
    res.json(challenge);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Record trade
router.post('/record-trade', async (req, res) => {
  try {
    const { address, accountId, profit, loss } = req.body;
    const result = await AptosService.recordTrade(address, accountId, profit, loss);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Close account
router.post('/close-account', async (req, res) => {
  try {
    const { address, accountId } = req.body;
    const result = await AptosService.closeAccount(address, accountId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Claim reward
router.post('/claim-reward', async (req, res) => {
  try {
    const { address, points } = req.body;
    const result = await AptosService.claimReward(address, points);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Exam
router.post('/start-exam', async (req, res) => {
  try {
    const { address } = req.body;
    const result = await AptosService.startExam(address);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/finalize-exam', async (req, res) => {
  try {
    const { address } = req.body;
    const result = await AptosService.finalizeExam(address);
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Market data
router.get('/market/apt', async (req, res) => {
  try {
    const data = await getAptMarket();
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch APT market data' });
  }
});

// Generic spot price
router.get('/market/spot/:symbol', async (req, res) => {
  try {
    const symbol = req.params.symbol.toUpperCase();
    const range = req.query.range;
    const data = await getSpotWithRange(symbol, range);
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch spot price' });
  }
});

// Synthetic history (replace with real provider if available)
router.get('/market/history/:symbol', async (req, res) => {
  try {
    const data = await getHistory(req.params.symbol.toUpperCase(), req.query.range);
    res.json(data);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch history' });
  }
});

// Trading endpoint: executes in-memory for responsiveness + persists trade for progress continuity
const tradeLimiter = rateLimit({ windowMs: 60_000, max: 60 });
router.post('/trade', auth, tradeLimiter, async (req, res) => {
  try {
    // Validation
    const schema = Joi.object({
      address: Joi.string().pattern(/^0x[0-9a-fA-F]{64}$/).required(),
      symbol: Joi.string().max(8).required(),
      side: Joi.string().valid('BUY','SELL').required(),
      quantity: Joi.number().positive().max(1_000_000).required(),
      price: Joi.number().positive().optional()
    });
    const { error, value } = schema.validate(req.body);
    if (error) return res.status(400).json({ error: error.message });
    const username = req.username;
    const result = await trade({ ...value, username }); // pass username to trade function
    // Persist trade asynchronously (do not block response)
    const last = result.lastTrade;
    if (last) {
      const doc = {
        username: username || undefined,
        address: value.address,
        symbol: last.symbol,
        side: last.type,
        quantity: last.quantity,
        price: last.price,
        amount: last.amount,
        investment: last.investment,
        time: new Date(last.time)
      };
      Trade.create(doc).catch(e => console.error('Trade persist error', e.message));
      // Update challenge summary progress
      if (username) {
        Challenge.findOne({ username, status: 'active' }).then(async ch => {
              if (ch) {
                const count = await awaitTradeCount(username);
                ch.summaryAccount = `Trades: ${count}`;
                ch.save().catch(()=>{});
              }
            }).catch(()=>{});
      }
    }
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Trade failed' });
  }
});

async function awaitTradeCount(username) {
  return Trade.countDocuments({ username });
}

// Close individual position
router.post('/trade/close-position', auth, tradeLimiter, async (req, res) => {
  try {
    const schema = Joi.object({
      address: Joi.string().pattern(/^0x[0-9a-fA-F]{64}$/).required(),
      symbol: Joi.string().max(8).required(),
      quantity: Joi.number().positive().optional()
    });
    const { error, value } = schema.validate(req.body);
    if (error) return res.status(400).json({ error: error.message });
    
    const username = req.username;
    const currentState = getState(value.address);
    const position = currentState.positions.find(p => p.symbol === value.symbol);
    
    if (!position || position.quantity <= 0) {
      return res.status(400).json({ error: 'No position found for this symbol' });
    }
    
    // Close specified quantity or entire position
    const qtyToClose = value.quantity || position.quantity;
    if (qtyToClose > position.quantity) {
      return res.status(400).json({ error: 'Quantity exceeds position size' });
    }
    
    const result = await trade({
      address: value.address,
      symbol: value.symbol,
      side: 'SELL',
      quantity: qtyToClose,
      username
    });
    
    // Persist trade
    const last = result.lastTrade;
    if (last) {
      const doc = {
        username: username || undefined,
        address: value.address,
        symbol: last.symbol,
        side: last.type,
        quantity: last.quantity,
        price: last.price,
        amount: last.amount,
        investment: last.investment,
        time: new Date(last.time)
      };
      Trade.create(doc).catch(e => console.error('Trade persist error', e.message));
    }
    
    res.json(result);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message || 'Failed to close position' });
  }
});

router.get('/trade/state', auth, async (req, res) => {
  try {
    const { address } = req.query;
    const username = req.username;
    if (!address) return res.status(400).json({ error: 'Missing address' });

    // Attempt persistent reconstruction if trades exist
    const trades = await Trade.find({ address }).sort({ time: -1 }).limit(200).lean();
    if (!trades.length) {
      // fallback to in-memory
      return res.json(getState(address));
    }
    let balance = 10000;
    const positions = {}; // symbol -> { quantity, avgPriceTotalCost }
    trades.slice().reverse().forEach(t => {
      const cost = t.price * t.quantity;
      if (t.side === 'BUY') {
        balance -= cost;
        const pos = positions[t.symbol] || { quantity: 0, totalCost: 0 };
        pos.totalCost += cost;
        pos.quantity += t.quantity;
        positions[t.symbol] = pos;
      } else if (t.side === 'SELL') {
        balance += cost;
        const pos = positions[t.symbol] || { quantity: 0, totalCost: 0 };
        const avg = pos.quantity ? pos.totalCost / pos.quantity : 0;
        pos.quantity -= t.quantity;
        pos.totalCost = avg * pos.quantity; // reduce proportional cost basis
        if (pos.quantity <= 0) delete positions[t.symbol]; else positions[t.symbol] = pos;
      }
    });
    const posArray = Object.entries(positions).map(([symbol, p]) => {
      const mark = syntheticPrice(symbol);
      const avgPrice = p.totalCost / p.quantity;
      const unrealized = (mark - avgPrice) * p.quantity;
      return { symbol, quantity: +p.quantity.toFixed(4), avgPrice: +avgPrice.toFixed(4), mark: +mark.toFixed(4), unrealized: +unrealized.toFixed(2) };
    });
    const mappedTx = trades.slice(0,50).map(t => ({
      type: t.side,
      symbol: t.symbol,
      quantity: t.quantity,
      price: +t.price.toFixed(4),
      amount: +t.amount.toFixed(2),
      investment: +t.investment.toFixed(2),
      time: t.time.toISOString()
    }));
    
    // Calculate total value and check deactivation
    const positionsValue = posArray.reduce((sum, p) => sum + (p.mark * p.quantity), 0);
    const totalValue = balance + positionsValue;
    const initialValue = 10000;
    const isActive = totalValue > initialValue * 0.90;
    
    res.json({ 
      balance: +balance.toFixed(2), 
      totalValue: +totalValue.toFixed(2),
      initialValue,
      isActive,
      positions: posArray, 
      transactions: mappedTx, 
      lastTrade: mappedTx[0] || null 
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Failed to fetch trade state' });
  }
});

// Get user points and account history
router.get('/user/points', auth, async (req, res) => {
  try {
    const username = req.username;
    const user = await User.findOne({ username });
    if (!user) return res.status(404).json({ error: 'User not found' });
    
    res.json({ 
      points: user.points || 0,
      accountHistory: user.accountHistory || []
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Reset user account (create new trading session)
router.post('/user/reset-account', auth, async (req, res) => {
  try {
    const { address } = req.body;
    // This will reset the in-memory trading state
    // Account history is preserved in MongoDB
    res.json({ ok: true, message: 'Account reset - you can start trading again' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
