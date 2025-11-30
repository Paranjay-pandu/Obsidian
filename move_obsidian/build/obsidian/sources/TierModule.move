module 0x790388f73cec7c084169dc70c88112b80f404ee68eb025398b0edac3010bae1a::TierModule {
    use std::error;
    use std::signer;
    use std::timestamp;
    use aptos_std::table::{Self as table, Table};

    const MODULE_ADDR: address = @0x790388f73cec7c084169dc70c88112b80f404ee68eb025398b0edac3010bae1a;

    const E_NOT_AUTHORIZED: u64 = 1;
    const E_USER_ALREADY_EXISTS: u64 = 2;

    struct User has store {
        points: u64,
        tier_level: u8,
        free_accounts: u8,
        streak_days: u64,
        last_update_ts: u64,
    }

    struct TierStore has key {
        users: Table<address, User>,
    }

    public entry fun init(admin: &signer) {
        ensure_admin(admin);
        ensure_store_resource(admin);
    }

    public entry fun init_user(admin: &signer, user: address) acquires TierStore {
        ensure_store_resource(admin);
        let store = borrow_global_mut<TierStore>(MODULE_ADDR);

        if (table::contains(&store.users, user)) {
            abort error::already_exists(E_USER_ALREADY_EXISTS);
        };

        table::add(
            &mut store.users,
            user,
            User {
                points: 0,
                tier_level: 1,
                free_accounts: 5,
                streak_days: 0,
                last_update_ts: timestamp::now_seconds(),
            }
        );
    }

    public entry fun add_points(admin: &signer, user: address, delta: u64) acquires TierStore {
        ensure_store_resource(admin);
        let store = borrow_global_mut<TierStore>(MODULE_ADDR);
        let user_state = borrow_or_create_user(store, user);
        user_state.points = user_state.points + delta;
        user_state.last_update_ts = timestamp::now_seconds();
    }

    public entry fun promote_tier(admin: &signer, user: address) acquires TierStore {
        ensure_store_resource(admin);
        let store = borrow_global_mut<TierStore>(MODULE_ADDR);
        let user_state = borrow_or_create_user(store, user);
        user_state.tier_level = user_state.tier_level + 1;
    }

    public fun get_user_state(user: address): (u64, u8, u8, u64) acquires TierStore {
        if (!exists<TierStore>(MODULE_ADDR)) {
            return (0, 0, 0, 0);
        };

        let store = borrow_global<TierStore>(MODULE_ADDR);
        if (!table::contains(&store.users, user)) {
            return (0, 0, 0, 0);
        };

        let state = table::borrow(&store.users, user);
        (state.points, state.tier_level, state.free_accounts, state.streak_days)
    }

    fun ensure_admin(admin: &signer) {
        assert!(signer::address_of(admin) == MODULE_ADDR, error::permission_denied(E_NOT_AUTHORIZED));
    }

    fun ensure_store_resource(admin: &signer) {
        ensure_admin(admin);
        let addr = signer::address_of(admin);
        if (!exists<TierStore>(addr)) {
            move_to<TierStore>(
                admin,
                TierStore {
                    users: table::new<address, User>(),
                }
            );
        };
    }

    fun borrow_or_create_user(store: &mut TierStore, user: address): &mut User {
        if (!table::contains(&store.users, user)) {
            table::add(
                &mut store.users,
                user,
                User {
                    points: 0,
                    tier_level: 1,
                    free_accounts: 5,
                    streak_days: 0,
                    last_update_ts: timestamp::now_seconds(),
                }
            );
        };
        table::borrow_mut(&mut store.users, user)
    }

    // tier events removed for now
}
