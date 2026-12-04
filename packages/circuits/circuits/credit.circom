pragma circom 2.1.9;

// CredPass credit threshold circuit (see packages/score-spec/SPEC.md and docs/PLAN.md 5.2).
//
// Proves: "the ME ID whose on-chain accumulator is `acc` with `count` records has
//          BASE + pos - neg >= threshold at time `now`"
// without revealing any record's kind/outcome, nor the score itself.
//
// Because the circuit must rebuild exactly `acc` from ALL `count` records in order,
// the holder cannot drop (negative) records or reorder/tamper with them.

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/comparators.circom";
include "circomlib/circuits/bitify.circom";

template CreditThreshold(N) {
    // ---- public inputs (order is the shared contract: D-009) ----
    signal input meIdKey;
    signal input acc;
    signal input count;
    signal input now;
    signal input threshold;
    signal input context;

    // ---- private inputs ----
    signal input kind[N];
    signal input outcome[N];
    signal input salt[N];
    signal input weight[N];
    signal input t[N];

    // Exposed (non-public) intermediate sums; tests read them from the witness (G4).
    signal pos;
    signal neg;

    var BASE = 50;
    var DAY = 86400;
    var NEG_MULTIPLIER = 3;

    // ---- range checks on public inputs ----
    component countBits = Num2Bits(6);
    countBits.in <== count;
    component countLeN = LessThan(6);
    countLeN.in[0] <== count;
    countLeN.in[1] <== N + 1;
    countLeN.out === 1;

    component nowBits = Num2Bits(64);
    nowBits.in <== now;
    component thresholdBits = Num2Bits(32);
    thresholdBits.in <== threshold;

    // ---- per-record components ----
    component isActive[N];
    component tBits[N];
    component tLeNow[N];
    component lt90[N];
    component lt180[N];
    component lt365[N];
    component ccHash[N];
    component leafHash[N];
    component accHash[N];

    signal active[N];
    signal wTmp[N];
    signal ageSafe[N];
    signal decay[N];
    signal c[N];
    signal ca[N];
    signal posTerm[N];
    signal negTerm[N];
    signal a[N + 1];
    signal accDelta[N];

    var posSum = 0;
    var negSum = 0;
    a[0] <== 0;

    for (var i = 0; i < N; i++) {
        // active[i] = (i < count)
        isActive[i] = LessThan(6);
        isActive[i].in[0] <== i;
        isActive[i].in[1] <== count;
        active[i] <== isActive[i].out;

        // outcome in {0,1}
        outcome[i] * (outcome[i] - 1) === 0;

        // weight in {1,2,4}
        wTmp[i] <== (weight[i] - 1) * (weight[i] - 2);
        wTmp[i] * (weight[i] - 4) === 0;

        // t is a 64-bit timestamp and, for active records, t <= now
        tBits[i] = Num2Bits(64);
        tBits[i].in <== t[i];
        tLeNow[i] = LessEqThan(64);
        tLeNow[i].in[0] <== t[i];
        tLeNow[i].in[1] <== now;
        active[i] * (1 - tLeNow[i].out) === 0;

        // age (0 for inactive slots so comparators stay in range)
        ageSafe[i] <== active[i] * (now - t[i]);

        lt90[i] = LessThan(64);
        lt90[i].in[0] <== ageSafe[i];
        lt90[i].in[1] <== 90 * DAY;
        lt180[i] = LessThan(64);
        lt180[i].in[0] <== ageSafe[i];
        lt180[i].in[1] <== 180 * DAY;
        lt365[i] = LessThan(64);
        lt365[i].in[0] <== ageSafe[i];
        lt365[i].in[1] <== 365 * DAY;
        // lt90 => lt180 => lt365, so decay is 4 / 2 / 1 / 0
        decay[i] <== 2 * lt90[i].out + lt180[i].out + lt365[i].out;

        c[i] <== weight[i] * decay[i];
        ca[i] <== active[i] * c[i];
        posTerm[i] <== ca[i] * outcome[i];
        negTerm[i] <== (ca[i] - posTerm[i]) * NEG_MULTIPLIER;
        posSum += posTerm[i];
        negSum += negTerm[i];

        // accumulator chain: a[i+1] = active ? Poseidon(a[i], leaf) : a[i]
        ccHash[i] = Poseidon(3);
        ccHash[i].inputs[0] <== kind[i];
        ccHash[i].inputs[1] <== outcome[i];
        ccHash[i].inputs[2] <== salt[i];

        leafHash[i] = Poseidon(3);
        leafHash[i].inputs[0] <== ccHash[i].out;
        leafHash[i].inputs[1] <== weight[i];
        leafHash[i].inputs[2] <== t[i];

        accHash[i] = Poseidon(2);
        accHash[i].inputs[0] <== a[i];
        accHash[i].inputs[1] <== leafHash[i].out;

        accDelta[i] <== active[i] * (accHash[i].out - a[i]);
        a[i + 1] <== a[i] + accDelta[i];
    }

    a[N] === acc;

    pos <== posSum;
    neg <== negSum;

    // BASE + pos >= neg + threshold  (all values < 2^33, so 64-bit compare is safe)
    component ge = GreaterEqThan(64);
    ge.in[0] <== BASE + pos;
    ge.in[1] <== neg + threshold;
    ge.out === 1;

    // Bind identity and request context to the proof (prevents optimiser removal).
    signal meIdKeySq;
    signal contextSq;
    meIdKeySq <== meIdKey * meIdKey;
    contextSq <== context * context;
}

component main {public [meIdKey, acc, count, now, threshold, context]} = CreditThreshold(32);
