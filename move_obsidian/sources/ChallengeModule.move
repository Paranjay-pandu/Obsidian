module 0x790388f73cec7c084169dc70c88112b80f404ee68eb025398b0edac3010bae1a::ChallengeModule {
    use std::error;
    use std::signer;
    use std::timestamp;
    use std::vector;
    use aptos_std::table::{Self as table, Table};

    const MODULE_ADDR: address = @0x790388f73cec7c084169dc70c88112b80f404ee68eb025398b0edac3010bae1a;

    const E_NOT_AUTHORIZED: u64 = 1;
    const E_ACCOUNT_NOT_FOUND: u64 = 2;

    struct DummyAccount has drop, store {
        id: u64,
        profit: u64,
        loss: u64,
        start_ts: u64,
        open: bool,
    }

    struct UserAccounts has store {
        next_id: u64,
        accounts: vector<DummyAccount>,
    }

    struct AccountBook has key {
        accounts: Table<address, UserAccounts>,
    }

    public entry fun init(admin: &signer) {
        ensure_admin(admin);
        ensure_book_resource(admin);
    }

    public entry fun create_accounts(admin: &signer, user: address, count: u64) acquires AccountBook {
        ensure_book_resource(admin);
        let book = borrow_global_mut<AccountBook>(MODULE_ADDR);
        let ua = borrow_or_create_user(book, user);
        let i = 0;

        while (i < count) {
            let id = ua.next_id;
            ua.next_id = id + 1;

            vector::push_back(
                &mut ua.accounts,
                DummyAccount {
                    id,
                    profit: 0,
                    loss: 0,
                    start_ts: timestamp::now_seconds(),
                    open: true,
                }
            );

            i = i + 1;
        };
    }

    public entry fun record_trade(admin: &signer, user: address, account_id: u64, profit_delta: u64, loss_delta: u64) acquires AccountBook {
        ensure_book_resource(admin);
        let book = borrow_global_mut<AccountBook>(MODULE_ADDR);
        let ua = borrow_or_create_user(book, user);
        let len = vector::length(&ua.accounts);
        let i = 0;

        while (i < len) {
            let acc_ref = vector::borrow_mut(&mut ua.accounts, i);
            if (acc_ref.id == account_id && acc_ref.open) {
                acc_ref.profit = acc_ref.profit + profit_delta;
                acc_ref.loss = acc_ref.loss + loss_delta;
                return;
            };
            i = i + 1;
        };

        abort error::invalid_argument(E_ACCOUNT_NOT_FOUND);
    }

    public entry fun close_account(admin: &signer, user: address, account_id: u64) acquires AccountBook {
        ensure_book_resource(admin);
        let book = borrow_global_mut<AccountBook>(MODULE_ADDR);
        let ua = borrow_or_create_user(book, user);
        let len = vector::length(&ua.accounts);
        let i = 0;

        while (i < len) {
            let acc_ref = vector::borrow_mut(&mut ua.accounts, i);
            if (acc_ref.id == account_id && acc_ref.open) {
                acc_ref.open = false;
                return;
            };
            i = i + 1;
        };

        abort error::invalid_argument(E_ACCOUNT_NOT_FOUND);
    }

    public fun get_accounts(user: address): vector<u64> acquires AccountBook {
        if (!exists<AccountBook>(MODULE_ADDR)) {
            return vector[];
        };

        let book = borrow_global<AccountBook>(MODULE_ADDR);
        if (!table::contains(&book.accounts, user)) {
            return vector[];
        };

        let ua = table::borrow(&book.accounts, user);
        let ids = vector[];
        let len = vector::length(&ua.accounts);
        let i = 0;

        while (i < len) {
            let acc_ref = vector::borrow(&ua.accounts, i);
            if (acc_ref.open) {
                vector::push_back(&mut ids, acc_ref.id);
            };
            i = i + 1;
        };

        ids
    }

    public fun get_account(user: address, account_id: u64): (u64, u64, u64, bool) acquires AccountBook {
        if (!exists<AccountBook>(MODULE_ADDR)) {
            return (0, 0, 0, false);
        };

        let book = borrow_global<AccountBook>(MODULE_ADDR);
        if (!table::contains(&book.accounts, user)) {
            return (0, 0, 0, false);
        };

        let ua = table::borrow(&book.accounts, user);
        let len = vector::length(&ua.accounts);
        let i = 0;

        while (i < len) {
            let acc_ref = vector::borrow(&ua.accounts, i);
            if (acc_ref.id == account_id) {
                return (acc_ref.profit, acc_ref.loss, acc_ref.start_ts, acc_ref.open);
            };
            i = i + 1;
        };

        (0, 0, 0, false)
    }

    fun ensure_admin(admin: &signer) {
        assert!(signer::address_of(admin) == MODULE_ADDR, error::permission_denied(E_NOT_AUTHORIZED));
    }

    fun ensure_book_resource(admin: &signer) {
        ensure_admin(admin);
        let addr = signer::address_of(admin);
        if (!exists<AccountBook>(addr)) {
            move_to<AccountBook>(admin, AccountBook { accounts: table::new<address, UserAccounts>() });
        };
    }

    fun borrow_or_create_user(book: &mut AccountBook, user: address): &mut UserAccounts {
        if (!table::contains(&book.accounts, user)) {
            table::add(&mut book.accounts, user, UserAccounts { next_id: 1, accounts: vector[] });
        };
        table::borrow_mut(&mut book.accounts, user)
    }

    // events removed for simplicity
}
