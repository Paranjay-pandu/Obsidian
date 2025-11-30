module 0x790388f73cec7c084169dc70c88112b80f404ee68eb025398b0edac3010bae1a::RewardsModule {
    use std::error;
    use std::signer;
    use aptos_std::table::{Self as table, Table};

    const MODULE_ADDR: address = @0x790388f73cec7c084169dc70c88112b80f404ee68eb025398b0edac3010bae1a;

    const E_NOT_AUTHORIZED: u64 = 1;

    struct RewardBalance has store {
        points: u64,
    }

    struct Snapshot has store {
        account_id: u64,
        hash: vector<u8>,
    }

    struct RewardStore has key {
        balances: Table<address, RewardBalance>,
        snapshots: Table<address, Snapshot>,
    }

    public entry fun init(admin: &signer) {
        ensure_admin(admin);
        ensure_store_resource(admin);
    }

    public entry fun mint_reward(admin: &signer, user: address, points: u64) acquires RewardStore {
        ensure_store_resource(admin);
        let store = borrow_global_mut<RewardStore>(MODULE_ADDR);
        let balance = borrow_or_create_balance(store, user);
        balance.points = balance.points + points;
    }

    public entry fun store_snapshot(admin: &signer, user: address, account_id: u64, hash: vector<u8>) acquires RewardStore {
        ensure_store_resource(admin);
        let store = borrow_global_mut<RewardStore>(MODULE_ADDR);
        if (table::contains(&store.snapshots, user)) {
            let snapshot_ref = table::borrow_mut(&mut store.snapshots, user);
            snapshot_ref.account_id = account_id;
            snapshot_ref.hash = hash;
        } else {
            table::add(&mut store.snapshots, user, Snapshot { account_id, hash });
        };
    }

    public entry fun issue_boost_capsule(admin: &signer, _user: address, _capsule_type: u8) {
        ensure_store_resource(admin);
        // placeholder for future boost capsule logic
    }

    public fun get_balance(user: address): u64 acquires RewardStore {
        if (!exists<RewardStore>(MODULE_ADDR)) {
            return 0;
        };

        let store = borrow_global<RewardStore>(MODULE_ADDR);
        if (!table::contains(&store.balances, user)) {
            return 0;
        };

        table::borrow(&store.balances, user).points
    }

    fun ensure_admin(admin: &signer) {
        assert!(signer::address_of(admin) == MODULE_ADDR, error::permission_denied(E_NOT_AUTHORIZED));
    }

    fun ensure_store_resource(admin: &signer) {
        ensure_admin(admin);
        let addr = signer::address_of(admin);
        if (!exists<RewardStore>(addr)) {
            move_to<RewardStore>(
                admin,
                RewardStore {
                    balances: table::new<address, RewardBalance>(),
                    snapshots: table::new<address, Snapshot>(),
                }
            );
        };
    }

    fun borrow_or_create_balance(store: &mut RewardStore, user: address): &mut RewardBalance {
        if (!table::contains(&store.balances, user)) {
            table::add(&mut store.balances, user, RewardBalance { points: 0 });
        };
        table::borrow_mut(&mut store.balances, user)
    }
}
