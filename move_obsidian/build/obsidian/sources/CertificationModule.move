module 0x790388f73cec7c084169dc70c88112b80f404ee68eb025398b0edac3010bae1a::CertificationModule {
    use std::error;
    use std::signer;
    use std::timestamp;
    use aptos_std::table::{Self as table, Table};

    const MODULE_ADDR: address = @0x790388f73cec7c084169dc70c88112b80f404ee68eb025398b0edac3010bae1a;

    const E_NOT_AUTHORIZED: u64 = 1;
    const E_EXAM_NOT_FOUND: u64 = 2;

    const DEFAULT_MAX_LOSS_BPS: u64 = 1000;
    const DEFAULT_TARGET_PROFIT_BPS: u64 = 1500;

    struct Exam has store {
        started: bool,
        finalized: bool,
        profit: u64,
        loss: u64,
        start_ts: u64,
        max_loss_bps: u64,
        target_profit_bps: u64,
    }

    struct CertificationStore has key {
        eligibility: Table<address, bool>,
        exams: Table<address, Exam>,
    }

    public entry fun init(admin: &signer) {
        ensure_admin(admin);
        ensure_store_resource(admin);
    }

    public entry fun mark_eligible(admin: &signer, user: address) acquires CertificationStore {
        ensure_store_resource(admin);
        let store = borrow_global_mut<CertificationStore>(MODULE_ADDR);
        if (table::contains(&store.eligibility, user)) {
            let flag = table::borrow_mut(&mut store.eligibility, user);
            *flag = true;
        } else {
            table::add(&mut store.eligibility, user, true);
        };
    }

    public fun check_eligibility(user: address): bool acquires CertificationStore {
        if (!exists<CertificationStore>(MODULE_ADDR)) {
            return false;
        };

        let store = borrow_global<CertificationStore>(MODULE_ADDR);
        if (!table::contains(&store.eligibility, user)) {
            return false;
        };

        *table::borrow(&store.eligibility, user)
    }

    public entry fun start_exam(admin: &signer, user: address) acquires CertificationStore {
        ensure_store_resource(admin);
        let store = borrow_global_mut<CertificationStore>(MODULE_ADDR);
        let now = timestamp::now_seconds();

        if (table::contains(&store.exams, user)) {
            let exam_ref = table::borrow_mut(&mut store.exams, user);
            exam_ref.started = true;
            exam_ref.finalized = false;
            exam_ref.profit = 0;
            exam_ref.loss = 0;
            exam_ref.start_ts = now;
            exam_ref.max_loss_bps = DEFAULT_MAX_LOSS_BPS;
            exam_ref.target_profit_bps = DEFAULT_TARGET_PROFIT_BPS;
        } else {
            table::add(
                &mut store.exams,
                user,
                Exam {
                    started: true,
                    finalized: false,
                    profit: 0,
                    loss: 0,
                    start_ts: now,
                    max_loss_bps: DEFAULT_MAX_LOSS_BPS,
                    target_profit_bps: DEFAULT_TARGET_PROFIT_BPS,
                }
            );
        };
    }

    public entry fun finalize_exam(admin: &signer, user: address, profit: u64, loss: u64) acquires CertificationStore {
        ensure_store_resource(admin);
        let store = borrow_global_mut<CertificationStore>(MODULE_ADDR);

        if (!table::contains(&store.exams, user)) {
            abort error::not_found(E_EXAM_NOT_FOUND);
        };

        let exam = table::borrow_mut(&mut store.exams, user);
        exam.finalized = true;
        exam.profit = profit;
        exam.loss = loss;
    }

    public fun get_exam(user: address): (bool, bool, u64, u64, u64) acquires CertificationStore {
        if (!exists<CertificationStore>(MODULE_ADDR)) {
            return (false, false, 0, 0, 0);
        };

        let store = borrow_global<CertificationStore>(MODULE_ADDR);
        if (!table::contains(&store.exams, user)) {
            return (false, false, 0, 0, 0);
        };

        let exam = table::borrow(&store.exams, user);
        (exam.started, exam.finalized, exam.profit, exam.loss, exam.start_ts)
    }

    fun ensure_admin(admin: &signer) {
        assert!(signer::address_of(admin) == MODULE_ADDR, error::permission_denied(E_NOT_AUTHORIZED));
    }

    fun ensure_store_resource(admin: &signer) {
        ensure_admin(admin);
        let addr = signer::address_of(admin);
        if (!exists<CertificationStore>(addr)) {
            move_to<CertificationStore>(
                admin,
                CertificationStore {
                    eligibility: table::new<address, bool>(),
                    exams: table::new<address, Exam>(),
                }
            );
        };
    }

    // helper to borrow global mut removed; callers use borrow_global_mut directly
}
