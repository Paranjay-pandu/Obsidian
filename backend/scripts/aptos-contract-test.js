#!/usr/bin/env node
/*
 Aptos contract integration test (Testnet).
 Requires env:
   APTOS_NODE_URL
   APTOS_PRIVATE_KEY  (admin key for MODULE_ADDRESS)
   MODULE_ADDRESS     (published Move package address)

 It will:
 1) Read TierModule::get_user_state for TEST_USER
 2) add_points(TEST_USER, 10) and verify points increased
 3) create_accounts(TEST_USER, 2) and verify two accounts
 4) record_trade(TEST_USER, 1, 5, 1) and verify account state
 5) mint_reward(TEST_USER, 15) and verify balance
*/

require('dotenv').config();
const { Aptos, AptosConfig, Network, Account, Ed25519PrivateKey } = require('@aptos-labs/ts-sdk');

const NODE_URL = process.env.APTOS_NODE_URL || 'https://fullnode.testnet.aptoslabs.com/v1';
const MODULE_ADDRESS = process.env.MODULE_ADDRESS;
const PRIVATE_KEY_HEX = process.env.APTOS_PRIVATE_KEY;
const TEST_USER_ENV = process.env.TEST_USER_ADDRESS;
const VIEWS_ONLY = process.env.VIEWS_ONLY === '1' || process.argv.includes('--views-only');

function assertEnv() {
  if (!MODULE_ADDRESS) throw new Error('MODULE_ADDRESS not set');
  if (!PRIVATE_KEY_HEX) throw new Error('APTOS_PRIVATE_KEY not set');
}

function makeClient() {
  const config = new AptosConfig({ network: Network.TESTNET, fullnode: NODE_URL });
  const client = new Aptos(config);
  const signer = Account.fromPrivateKey({ privateKey: new Ed25519PrivateKey(PRIVATE_KEY_HEX) });
  return { client, signer };
}

async function submitEntry(client, signer, moduleFn, args = [], retries = 3) {
  const payload = { function: `${MODULE_ADDRESS}::${moduleFn}`, functionArguments: args };
  const tx = await client.transaction.build.simple({ sender: signer.accountAddress, data: payload });
  const committed = await client.signAndSubmitTransaction({ signer, transaction: tx });
  await client.waitForTransaction({ transactionHash: committed.hash });
  const full = await client.getTransactionByHash({ transactionHash: committed.hash });
  if (!full.success) {
    const err = new Error(`tx failed: ${full.vm_status || 'unknown'}`);
    err.tx = full;
    throw err;
  }
  return committed.hash;
}

async function withSubmitRetry(fn, label) {
  let attempt = 0;
  while (attempt < 3) {
    try { return await fn(); }
    catch (e) {
      const status = e?.status || e?.tx?.vm_status || e?.message || '';
      if (String(status).includes('Too Many Requests') || String(status).includes('rate limit')) {
        const delay = 1500 * (attempt + 1);
        print(false, `${label} rate-limited`, `retry in ${delay}ms`);
        await new Promise(r => setTimeout(r, delay));
        attempt++;
        continue;
      }
      throw e;
    }
  }
  throw new Error(`${label} failed after retries`);
}

// Helpers to read state via REST (works even if functions are not marked view)
async function getResource(client, account, resourceType) {
  try {
    const res = await client.getAccountResource({ accountAddress: account, resourceType });
    return res?.data;
  } catch (_) { return null; }
}

async function getTableItem(client, handle, keyType, valueType, key) {
  try {
    return await client.getTableItem({ handle, data: { key_type: keyType, value_type: valueType, key } });
  } catch (_) { return null; }
}

async function readTierUser(client, user) {
  const store = await getResource(client, MODULE_ADDRESS, `${MODULE_ADDRESS}::TierModule::TierStore`);
  if (!store) return { points: 0, tier_level: 0, free_accounts: 0, streak_days: 0 };
  const handle = store.users?.handle;
  if (!handle) return { points: 0, tier_level: 0, free_accounts: 0, streak_days: 0 };
  const u = await getTableItem(client, handle, 'address', `${MODULE_ADDRESS}::TierModule::User`, user);
  return u || { points: 0, tier_level: 0, free_accounts: 0, streak_days: 0 };
}

async function readAccounts(client, user) {
  const store = await getResource(client, MODULE_ADDRESS, `${MODULE_ADDRESS}::ChallengeModule::AccountBook`);
  if (!store) return { accounts: [] };
  const handle = store.accounts?.handle;
  if (!handle) return { accounts: [] };
  const ua = await getTableItem(client, handle, 'address', `${MODULE_ADDRESS}::ChallengeModule::UserAccounts`, user);
  return ua || { accounts: [] };
}

async function readReward(client, user) {
  const store = await getResource(client, MODULE_ADDRESS, `${MODULE_ADDRESS}::RewardsModule::RewardStore`);
  if (!store) return { points: 0 };
  const handle = store.balances?.handle;
  if (!handle) return { points: 0 };
  const bal = await getTableItem(client, handle, 'address', `${MODULE_ADDRESS}::RewardsModule::RewardBalance`, user);
  return bal || { points: 0 };
}

function print(ok, msg, extra = '') {
  const mark = ok ? '✔' : '✖';
  console.log(`${mark} ${msg}${extra ? ` - ${extra}` : ''}`);
}

(function normalizeEnv() {})

function normalizeAddress(addr) {
  const hex = String(addr).toLowerCase().replace(/^0x/, '');
  return '0x' + hex.padStart(64, '0');
}

(async () => {
  assertEnv();
  const { client, signer } = makeClient();
  const USER = normalizeAddress(TEST_USER_ENV || signer.accountAddress.toString());
  console.log(`Signer Address: ${signer.accountAddress.toString()}`);
  console.log(`Module Address: ${MODULE_ADDRESS}`);
  console.log(`Test User     : ${USER}`);

  // 1) Baseline Tier state
  const beforeState = await readTierUser(client, USER);
  const beforePoints = Number(beforeState.points || 0);
  print(true, 'Read Tier before', `${beforePoints} pts`);

  if (VIEWS_ONLY) {
    print(true, 'Views-only mode enabled', 'Skipping mutations');
    process.exit(0);
  }

  // 2) Add points
  await withSubmitRetry(() => submitEntry(client, signer, 'TierModule::add_points', [USER, '10']), 'add_points');
  const afterState = await readTierUser(client, USER);
  const afterPoints = Number(afterState.points || 0);
  print(afterPoints >= beforePoints + 10, 'add_points applied', `${beforePoints} -> ${afterPoints}`);

  // 3) Create accounts (2)
  await withSubmitRetry(() => submitEntry(client, signer, 'ChallengeModule::create_accounts', [USER, '2']), 'create_accounts');
  const uaAfter = await readAccounts(client, USER);
  const ids = Array.isArray(uaAfter.accounts) ? uaAfter.accounts.map(a => Number(a.id)) : [];
  print(ids.length >= 2, 'create_accounts created IDs', ids.join(','));

  // 4) Record trade on id 1
  const targetId = ids[0] || 1;
  await withSubmitRetry(() => submitEntry(client, signer, 'ChallengeModule::record_trade', [USER, String(targetId), '5', '1']), 'record_trade');
  const uaAfterTrade = await readAccounts(client, USER);
  const acc = (uaAfterTrade.accounts || []).find(a => Number(a.id) === targetId) || { profit: 0, loss: 0 };
  const [profit, loss] = [Number(acc.profit || 0), Number(acc.loss || 0)];
  print(profit >= 5 && loss >= 1, 'record_trade updated account', `profit=${profit}, loss=${loss}`);

  // 5) Mint reward 15
  const beforeBal = await readReward(client, USER);
  const beforePts = Number(beforeBal.points || 0);
  await withSubmitRetry(() => submitEntry(client, signer, 'RewardsModule::mint_reward', [USER, '15']), 'mint_reward');
  const afterBal = await readReward(client, USER);
  const afterPts = Number(afterBal.points || 0);
  print(afterPts >= beforePts + 15, 'mint_reward applied', `${beforePts} -> ${afterPts}`);

  console.log('\nDone. If any ✖ appeared, the contract behavior needs review.');
})().catch((e) => {
  console.error('Contract test failed:', e);
  process.exit(1);
});
