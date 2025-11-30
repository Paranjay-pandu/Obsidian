'use strict';

// Lightweight in-memory store to simulate on-chain state for POC
const store = {
  wallets: new Map(), // userId -> { address, privateKey }
  tiers: new Map(),   // address -> { tier, points }
  challenges: new Map(), // address -> [{ id, tier, createdAt, expiresAt, profit, loss, closed }]
  pots: new Map(), // address -> [{ accountId, hash }]
  exams: new Map(), // address -> { started: boolean, finalized: boolean }
};

function now() { return Date.now(); }
function addDays(ts, d) { return ts + d * 24 * 60 * 60 * 1000; }
function newId() { return Math.floor(Math.random() * 1e9); }

const TierConfig = {
  0: { name: 'Student', accounts: 10, profitTarget: 15 },
  1: { name: 'Practitioner', accounts: 6, profitTarget: 10 },
  2: { name: 'Master', accounts: 1, profitTarget: 10 },
};

module.exports = {
  async createEmbeddedWallet(userId = `user-${newId()}`) {
    const address = `0x${(Math.random().toString(16).slice(2)).padEnd(64, '0')}`;
    const privateKey = `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
    store.wallets.set(userId, { address, privateKey });
    if (!store.tiers.has(address)) store.tiers.set(address, { tier: 0, points: 0 });
    return { userId, address };
  },

  async getTierStatus(address) {
    const tier = store.tiers.get(address) || { tier: 0, points: 0 };
    const challenges = store.challenges.get(address) || [];
    return { ...tier, activeAccounts: challenges.filter(c => !c.closed).length };
  },

  async startChallenge(address, tier) {
    const cfg = TierConfig[tier ?? 0] || TierConfig[0];
    const list = store.challenges.get(address) || [];
    const createdAt = now();
    const expiresAt = addDays(createdAt, 3);
    const initialBalance = 10000; // Each account starts with $10k
    for (let i = 0; i < cfg.accounts; i++) {
      const accAddress = `0x${(Math.random().toString(16).slice(2)).padEnd(64, '0')}`;
      list.push({ id: newId(), address: accAddress, tier, createdAt, expiresAt, profit: 0, loss: 0, closed: false, initialBalance, currentBalance: initialBalance });
    }
    store.challenges.set(address, list);
    return { accounts: list.filter(a => !a.closed), expiresAt };
  },

  async recordTrade(address, accountId, profit = 0, loss = 0) {
    const list = store.challenges.get(address) || [];
    const acc = list.find(a => a.id === accountId);
    if (!acc) throw new Error('Account not found');
    if (acc.closed) throw new Error('Account closed');
    acc.profit += Number(profit) || 0;
    acc.loss += Number(loss) || 0;
    acc.currentBalance = acc.initialBalance + acc.profit - acc.loss;
    
    // Award points: positive for profit, negative for loss
    const tier = store.tiers.get(address) || { tier: 0, points: 0 };
    const pnl = (Number(profit) || 0) - (Number(loss) || 0);
    tier.points += pnl; // Can be negative
    
    // Auto-destroy account if loss exceeds 10% of initial balance
    const lossPercent = (acc.loss / acc.initialBalance) * 100;
    if (lossPercent >= 10) {
      acc.closed = true;
      tier.points -= 50; // Penalty for destroying account
    }
    
    store.tiers.set(address, tier);
    
    // Check if all accounts are closed (challenge dismissed)
    const remaining = list.filter(a => !a.closed).length;
    const dismissed = remaining === 0;
    
    return { account: acc, points: tier.points, destroyed: acc.closed && lossPercent >= 10, dismissed };
  },

  async closeAccount(address, accountId) {
    const list = store.challenges.get(address) || [];
    const acc = list.find(a => a.id === accountId);
    if (!acc) throw new Error('Account not found');
    acc.closed = true;
    // store PoTS snapshot hash (simplified)
    const hash = Buffer.from(`${address}:${accountId}:${acc.profit}:${acc.loss}`).toString('hex').slice(0, 64);
    const pots = store.pots.get(address) || [];
    pots.push({ accountId, hash });
    store.pots.set(address, pots);
    // auto-promotion if all accounts closed and profit target met
    const remaining = list.filter(a => !a.closed).length;
    if (remaining === 0) {
      const tier = store.tiers.get(address) || { tier: 0, points: 0 };
      const cfg = TierConfig[tier.tier] || TierConfig[0];
      const totalProfit = list.reduce((s, a) => s + a.profit, 0);
      const totalLoss = list.reduce((s, a) => s + a.loss, 0);
      const net = totalProfit - totalLoss;
      if (net >= cfg.profitTarget) {
        tier.tier = Math.min(2, tier.tier + 1);
        store.tiers.set(address, tier);
      }
    }
    return { account: acc, potsHash: hash };
  },

  async claimReward(address, points) {
    const tier = store.tiers.get(address) || { tier: 0, points: 0 };
    const redeemed = Math.min(tier.points, Number(points) || 0);
    tier.points -= redeemed;
    store.tiers.set(address, tier);
    return { redeemed, remaining: tier.points, badge: redeemed > 50 ? 'Gold' : redeemed > 20 ? 'Silver' : 'Bronze' };
  },

  async startExam(address) {
    const t = store.tiers.get(address) || { tier: 0, points: 0 };
    if (t.tier < 2) throw new Error('Not eligible. Master required');
    store.exams.set(address, { started: true, finalized: false });
    // create single strict account
    const createdAt = now();
    const expiresAt = addDays(createdAt, 3);
    const list = [{ id: newId(), tier: 2, createdAt, expiresAt, profit: 0, loss: 0, closed: false }];
    store.challenges.set(address, list);
    return { started: true, accountId: list[0].id };
  },

  async finalizeExam(address) {
    const ex = store.exams.get(address);
    if (!ex || !ex.started) throw new Error('Exam not started');
    const list = store.challenges.get(address) || [];
    const acc = list[0];
    if (!acc) throw new Error('Exam account missing');
    if (!acc.closed) throw new Error('Close the exam account first');
    // enforce rules: max 10% loss, 15% profit target
    const ok = acc.loss <= 10 && acc.profit >= 15;
    ex.finalized = true;
    store.exams.set(address, ex);
    return { passed: ok, profit: acc.profit, loss: acc.loss };
  },

  async getLeaderboard() {
    const entries = [];
    for (const [address, t] of store.tiers.entries()) {
      const list = store.challenges.get(address) || [];
      const net = list.reduce((s, a) => s + (a.profit - a.loss), 0);
      entries.push({ address, points: t.points, tier: t.tier, net });
    }
    entries.sort((a,b) => (b.points - a.points) || (b.net - a.net));
    return entries.slice(0, 20);
  }
};
