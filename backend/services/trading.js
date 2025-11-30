// Simple in-memory trading service (stub). Replace with persistence + Move calls later.
const User = require('../models/User');

const state = {
  users: {
    // address: { balance: number, positions: { [symbol]: { quantity: number, avgPrice: number } }, transactions: [] }
  }
};

function ensureUser(address) {
  if (!state.users[address]) {
    state.users[address] = { 
      balance: 10_000, 
      initialValue: 10_000,
      positions: {}, 
      transactions: [],
      isActive: true
    }; // starting balance
  }
  return state.users[address];
}

async function trade(payload) {
  const { address, symbol, side, quantity, username } = payload;
  if (!address || !symbol || !side || !quantity) {
    throw new Error('Missing trade fields');
  }
  const user = ensureUser(address);
  
  // Check if account is deactivated
  if (!user.isActive) {
    throw new Error('Account is deactivated due to 10% loss threshold');
  }
  
  const price = payload.price || syntheticPrice(symbol);
  const cost = price * quantity;

  if (side === 'BUY') {
    if (user.balance < cost) throw new Error('Insufficient balance');
    user.balance -= cost;
    const pos = user.positions[symbol] || { quantity: 0, avgPrice: 0 };
    const newQty = pos.quantity + quantity;
    pos.avgPrice = newQty === 0 ? 0 : (pos.avgPrice * pos.quantity + cost) / newQty;
    pos.quantity = newQty;
    user.positions[symbol] = pos;
  } else if (side === 'SELL') {
    const pos = user.positions[symbol];
    if (!pos || pos.quantity < quantity) throw new Error('Not enough position');
    pos.quantity -= quantity;
    user.balance += cost;
    if (pos.quantity === 0) delete user.positions[symbol];
  } else {
    throw new Error('Invalid side');
  }

  const txn = {
    type: side,
    symbol,
    quantity,
    price: +price.toFixed(4),
    amount: side === 'BUY' ? -cost : cost,
    investment: +cost.toFixed(2),
    time: new Date().toISOString()
  };
  user.transactions.unshift(txn);
  
  // Check if total value dropped by 10% and deactivate if needed
  await checkAndDeactivateAccount(user, address, username);

  return buildUserSnapshot(user, txn);
}

function syntheticPrice(symbol) {
  // Very naive deterministic pseudo-price by symbol and current minute
  const base = symbol.charCodeAt(0) * 0.5 + symbol.length * 2;
  const mod = (Date.now() / 60000) % 10;
  return base + Math.sin(mod) * base * 0.05;
}

async function checkAndDeactivateAccount(user, address, username) {
  // Calculate current total value
  const positionsValue = Object.entries(user.positions).reduce((sum, [sym, p]) => {
    const mark = syntheticPrice(sym);
    return sum + (mark * p.quantity);
  }, 0);
  const totalValue = user.balance + positionsValue;
  
  // Deactivate if total value dropped by 10% or more
  const lossThreshold = user.initialValue * 0.90;
  if (totalValue <= lossThreshold && user.isActive) {
    user.isActive = false;
    
    // Save deactivation history to MongoDB
    const profitLoss = totalValue - user.initialValue;
    const profitLossPercent = ((profitLoss / user.initialValue) * 100);
    const pointsEarned = Math.max(0, Math.floor(profitLoss / 10)); // 1 point per $10 profit
    
    try {
      const dbUser = await User.findOne({ address });
      if (dbUser) {
        dbUser.accountHistory.push({
          initialValue: user.initialValue,
          finalValue: totalValue,
          profitLoss,
          profitLossPercent,
          deactivatedAt: new Date(),
          tradesCount: user.transactions.length,
          positionsSnapshot: user.positions,
          reason: '10% loss threshold'
        });
        dbUser.points = (dbUser.points || 0) + pointsEarned;
        await dbUser.save();
      }
      
      // Check if user has an active challenge and end it
      if (username) {
        const Challenge = require('../models/Challenge');
        const activeChallenge = await Challenge.findOne({ username, status: 'active' });
        if (activeChallenge) {
          // Challenge ends when dummy account is deactivated
          activeChallenge.status = profitLoss >= 0 ? 'completed' : 'failed';
          activeChallenge.completedAt = new Date();
          activeChallenge.finalValue = totalValue;
          activeChallenge.profitLoss = profitLoss;
          activeChallenge.totalLossPercent = Math.abs(profitLossPercent);
          activeChallenge.pointsAwarded = pointsEarned;
          activeChallenge.summaryAccount = `${activeChallenge.status === 'completed' ? 'Profit' : 'Loss'}: ${profitLoss.toFixed(2)}`;
          await activeChallenge.save();
          console.log(`Challenge ended for ${username}: ${activeChallenge.status}, Points: ${pointsEarned}`);
        }
      }
    } catch (err) {
      console.error('Failed to save account history:', err);
    }
  }
}

function buildUserSnapshot(user, lastTrade = null) {
  const positions = Object.entries(user.positions).map(([sym, p]) => {
    const mark = syntheticPrice(sym);
    const unrealized = (mark - p.avgPrice) * p.quantity;
    return {
      symbol: sym,
      quantity: p.quantity,
      avgPrice: +p.avgPrice.toFixed(4),
      mark: +mark.toFixed(4),
      unrealized: +unrealized.toFixed(2)
    };
  });
  
  // Calculate total value (balance + position value)
  const positionsValue = positions.reduce((sum, p) => sum + (p.mark * p.quantity), 0);
  const totalValue = user.balance + positionsValue;

  return {
    balance: +user.balance.toFixed(2),
    totalValue: +totalValue.toFixed(2),
    initialValue: +user.initialValue.toFixed(2),
    isActive: user.isActive,
    positions,
    lastTrade,
    transactions: user.transactions.slice(0, 50).map((tx) => ({
      ...tx,
      amount: +tx.amount.toFixed(2),
      investment: +tx.investment.toFixed(2)
    }))
  };
}

function getState(address) {
  const user = ensureUser(address);
  return buildUserSnapshot(user, user.transactions[0] || null);
}

module.exports = { trade, getState, syntheticPrice };
