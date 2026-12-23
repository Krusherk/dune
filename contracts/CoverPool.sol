// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint64, externalEuint8, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaBscConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984Minimal} from "./interfaces/IERC7984Minimal.sol";

/// @title CoverPool — confidential mutual cover for gig workers (SealedCover)
/// @notice Get an insurance price without telling the insurer your private answers.
///
///         A gig worker answers five banded questions (age band, income
///         irregularity, work risk, health flag, past claims) and picks a cover
///         amount. Everything is encrypted in the browser. This contract
///         computes an encrypted risk score and premium on the ciphertexts:
///         only the worker can decrypt their own premium, and NOBODY — not the
///         pool, not the jury, not this contract — can decrypt the answers or
///         the score (no ACL grant is ever issued for them).
///
///         Premiums and claim payouts move in an ERC-7984 confidential token.
///         The pool can prove solvency (balance >= total encrypted liabilities)
///         by revealing a single boolean, verified on-chain with KMS signatures.
///
/// @dev Honest limits, by design and stated in the docs:
///      - Answer honesty: a (mock, in this deployment) attestor signs the exact
///        encrypted handles. FHE hides the answers; attestation is what would
///        prove them in production (clinic / platform / employer attesting bands).
///      - Claims: a 2-of-3 jury approves the trigger event. The jury never sees
///        answers, score, cover amount or payout amount.
///      - This is a mutual cover pool on testnet, not a licensed insurer.
///      - Public metadata: addresses, policy existence, timing, jury votes and
///        the solvency boolean. Amounts and answers are never public.
contract CoverPool is ZamaBscConfig {
    // ------------------------------------------------------------------ types

    enum PolicyStatus {
        None,
        PendingPayment, // premium pulled, waiting for paid-in-full proof
        Active,
        ClaimPending,
        Paid,
        Void // premium was short; refunded
    }

    struct Quote {
        address user;
        euint64 premium; // ACL: this contract + user
        euint64 cover; // ACL: this contract + user (clamped to bounds)
        euint64 riskScore; // ACL: NOBODY. Stored as a commitment only.
        uint64 expiry;
        bool used;
    }

    struct Policy {
        address holder;
        uint256 quoteId;
        euint64 cover; // ACL: this contract + holder
        euint64 premiumPaid; // amount actually pulled (ACL: this + holder)
        ebool paidInFull; // publicly decryptable once buyPolicy runs
        uint64 start;
        uint64 expiry;
        PolicyStatus status;
    }

    struct Claim {
        uint256 policyId;
        address claimant;
        bool eligible; // policy was Active and unexpired when filed (public fact)
        uint8 approvals;
        bool executed;
        euint64 payout; // amount actually paid (ACL: this + claimant)
    }

    // -------------------------------------------------------------- constants

    /// @notice Cover bounds in token base units (6-decimal confidential USD).
    uint64 public constant MIN_COVER = 10_000_000; // 10
    uint64 public constant MAX_COVER = 5_000_000_000; // 5,000
    uint64 public constant QUOTE_TTL = 1 days;
    uint64 public constant POLICY_TERM = 30 days;
    uint8 public constant JURY_THRESHOLD = 2;

    // Risk model (public weights, encrypted answers).
    // answers: [ageBand 0-4, incomeIrregularity 0-4, workRisk 0-4,
    //           healthFlag 0-2, pastClaims 0-3]; higher = riskier.
    // score max = 4*4 + 4*5 + 4*6 + 2*10 + 3*8 = 104.
    uint8 internal constant W_AGE = 4;
    uint8 internal constant W_INCOME = 5;
    uint8 internal constant W_WORK = 6;
    uint8 internal constant W_HEALTH = 10;
    uint8 internal constant W_CLAIMS = 8;

    // Premium tiers, basis points of cover per 30-day term.
    uint64 internal constant TIER1_MAX_SCORE = 25;
    uint64 internal constant TIER2_MAX_SCORE = 50;
    uint64 internal constant TIER3_MAX_SCORE = 75;
    uint64 internal constant RATE_TIER1_BPS = 200; // 2.00%
    uint64 internal constant RATE_TIER2_BPS = 350; // 3.50%
    uint64 internal constant RATE_TIER3_BPS = 550; // 5.50%
    uint64 internal constant RATE_TIER4_BPS = 800; // 8.00%

    // ------------------------------------------------------------------ state

    IERC7984Minimal public immutable token;
    address public owner;
    address public attestor; // MOCK attestor in this deployment (see docs)
    address[3] public jurors;

    uint256 public nextQuoteId = 1;
    uint256 public nextPolicyId = 1;
    uint256 public nextClaimId = 1;

    mapping(uint256 => Quote) private _quotes;
    mapping(uint256 => Policy) private _policies;
    mapping(uint256 => Claim) private _claims;
    mapping(uint256 => mapping(address => bool)) private _jurorVoted;
    mapping(address => uint256) public attestationNonce;

    /// @notice Sum of cover over Active/ClaimPending policies. ACL: this contract only.
    euint64 private _totalLiabilities;

    ebool private _pendingSolvency;
    uint64 public lastSolvencyAt;
    bool public lastSolvent;
    bool public solvencyKnown;

    bool private _locked;

    // ----------------------------------------------------------------- events
    // Events carry ids and addresses only — never amounts, answers or scores.

    event QuoteCreated(uint256 indexed quoteId, address indexed user);
    event PolicyPending(uint256 indexed policyId, address indexed holder, uint256 indexed quoteId);
    event PolicyActivated(uint256 indexed policyId);
    event PolicyVoided(uint256 indexed policyId);
    event ClaimFiled(uint256 indexed claimId, uint256 indexed policyId, address indexed claimant);
    event ClaimApproved(uint256 indexed claimId, address indexed juror, uint8 approvals);
    event ClaimExecuted(uint256 indexed claimId, uint256 indexed policyId);
    event SolvencyRequested(bytes32 handle);
    event SolvencyFinalized(bool solvent);
    event PoolFunded(address indexed funder);
    event AttestorChanged(address indexed attestor);
    event JurorChanged(uint8 indexed index, address indexed juror);

    // ----------------------------------------------------------------- errors

    error NotOwner();
    error NotJuror();
    error AlreadyVoted();
    error BadAttestation();
    error QuoteNotFound();
    error QuoteExpired();
    error QuoteUsed();
    error NotQuoteUser();
    error PolicyNotFound();
    error ClaimNotFound();
    error WrongStatus();
    error SolvencyHandleMismatch();
    error Reentrant();
    error ZeroAddress();
    error DuplicateJuror();
    error NotToken();

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    modifier nonReentrant() {
        if (_locked) revert Reentrant();
        _locked = true;
        _;
        _locked = false;
    }

    constructor(address token_, address attestor_, address[3] memory jurors_) {
        if (token_ == address(0) || attestor_ == address(0)) revert ZeroAddress();
        for (uint8 i = 0; i < 3; i++) {
            if (jurors_[i] == address(0)) revert ZeroAddress();
            for (uint8 j = i + 1; j < 3; j++) {
                if (jurors_[i] == jurors_[j]) revert DuplicateJuror();
            }
        }
        token = IERC7984Minimal(token_);
        owner = msg.sender;
        attestor = attestor_;
        jurors = jurors_;
        _totalLiabilities = FHE.asEuint64(0);
        FHE.allowThis(_totalLiabilities);
    }

    // ------------------------------------------------------------------ admin

    /// @notice Rotate the (mock) attestor. Owner is a single key in this
    ///         deployment — a known centralisation point, listed in REVIEW.md.
    function setAttestor(address attestor_) external onlyOwner {
        if (attestor_ == address(0)) revert ZeroAddress();
        attestor = attestor_;
        emit AttestorChanged(attestor_);
    }

    function setJuror(uint8 index, address juror) external onlyOwner {
        if (juror == address(0)) revert ZeroAddress();
        for (uint8 i = 0; i < 3; i++) {
            if (i != index && jurors[i] == juror) revert DuplicateJuror();
        }
        jurors[index] = juror;
        emit JurorChanged(index, juror);
    }

    function isJuror(address account) public view returns (bool) {
        return account == jurors[0] || account == jurors[1] || account == jurors[2];
    }

    // ------------------------------------------------------------------ quote

    /// @notice Price cover from encrypted answers. The attestor signature binds
    ///         the exact encrypted handles + user + nonce, so a quote cannot be
    ///         replayed or swapped for different answers after attestation.
    /// @param answers Five encrypted banded answers (see risk model above).
    /// @param encryptedCover Encrypted cover amount, clamped branchlessly to
    ///        [MIN_COVER, MAX_COVER] — out-of-range input is corrected, not
    ///        rejected, so the clamp itself leaks nothing.
    /// @param inputProof ZK proof for all six encrypted inputs.
    /// @param attestationExpiry Unix time the attestation stops being valid.
    /// @param attestationSig Attestor signature over attestationDigest(...).
    /// @return quoteId Id used to read the premium handle and to buy.
    function quote(
        externalEuint8[5] calldata answers,
        externalEuint64 encryptedCover,
        bytes calldata inputProof,
        uint64 attestationExpiry,
        bytes calldata attestationSig
    ) external returns (uint256 quoteId) {
        if (block.timestamp > attestationExpiry) revert BadAttestation();
        bytes32 digest = attestationDigest(
            msg.sender,
            answers,
            encryptedCover,
            attestationNonce[msg.sender],
            attestationExpiry
        );
        if (_recover(digest, attestationSig) != attestor) revert BadAttestation();
        attestationNonce[msg.sender] += 1;

        // Clamp each answer to its band range branchlessly: a lying client
        // sending 255 gets priced as the riskiest band, never wraps or reverts.
        euint64 score = FHE.asEuint64(0);
        score = FHE.add(score, FHE.mul(FHE.asEuint64(FHE.min(FHE.fromExternal(answers[0], inputProof), uint8(4))), uint64(W_AGE)));
        score = FHE.add(score, FHE.mul(FHE.asEuint64(FHE.min(FHE.fromExternal(answers[1], inputProof), uint8(4))), uint64(W_INCOME)));
        score = FHE.add(score, FHE.mul(FHE.asEuint64(FHE.min(FHE.fromExternal(answers[2], inputProof), uint8(4))), uint64(W_WORK)));
        score = FHE.add(score, FHE.mul(FHE.asEuint64(FHE.min(FHE.fromExternal(answers[3], inputProof), uint8(2))), uint64(W_HEALTH)));
        score = FHE.add(score, FHE.mul(FHE.asEuint64(FHE.min(FHE.fromExternal(answers[4], inputProof), uint8(3))), uint64(W_CLAIMS)));

        euint64 cover = FHE.fromExternal(encryptedCover, inputProof);
        cover = FHE.min(FHE.max(cover, MIN_COVER), MAX_COVER);

        // Branchless premium tier: rate depends on the encrypted score, the
        // chain never learns which tier was picked.
        euint64 rateBps = FHE.select(
            FHE.lt(score, TIER1_MAX_SCORE),
            FHE.asEuint64(RATE_TIER1_BPS),
            FHE.select(
                FHE.lt(score, TIER2_MAX_SCORE),
                FHE.asEuint64(RATE_TIER2_BPS),
                FHE.select(
                    FHE.lt(score, TIER3_MAX_SCORE),
                    FHE.asEuint64(RATE_TIER3_BPS),
                    FHE.asEuint64(RATE_TIER4_BPS)
                )
            )
        );
        euint64 premium = FHE.div(FHE.mul(cover, rateBps), uint64(10_000));

        FHE.allowThis(premium);
        FHE.allow(premium, msg.sender);
        FHE.allowThis(cover);
        FHE.allow(cover, msg.sender);
        // Deliberately NO allow/allowThis on `score`: nobody can decrypt it,
        // including this contract. It is stored only as a commitment handle.

        quoteId = nextQuoteId++;
        _quotes[quoteId] = Quote({
            user: msg.sender,
            premium: premium,
            cover: cover,
            riskScore: score,
            expiry: uint64(block.timestamp) + QUOTE_TTL,
            used: false
        });
        emit QuoteCreated(quoteId, msg.sender);
    }

    /// @notice The exact digest the attestor signs. Frontend/attestor service
    ///         must reproduce this; see docs/FRONTEND_INTEGRATION.md.
    function attestationDigest(
        address user,
        externalEuint8[5] calldata answers,
        externalEuint64 encryptedCover,
        uint256 nonce,
        uint64 expiry
    ) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                "SealedCoverAttestation",
                block.chainid,
                address(this),
                user,
                answers[0],
                answers[1],
                answers[2],
                answers[3],
                answers[4],
                encryptedCover,
                nonce,
                expiry
            )
        );
    }

    // -------------------------------------------------------------------- buy

    /// @notice Buy the quoted policy. Caller must first setOperator(this) on the
    ///         token. ERC-7984 transfers move min(amount, balance) without
    ///         reverting, so this only pulls the premium; the policy activates
    ///         in finalizeBuy once the paid-in-full boolean is publicly
    ///         decrypted and verified. A short payment voids + refunds instead
    ///         of issuing underpaid cover.
    function buyPolicy(uint256 quoteId) external nonReentrant returns (uint256 policyId) {
        Quote storage q = _quotes[quoteId];
        if (q.user == address(0)) revert QuoteNotFound();
        if (q.user != msg.sender) revert NotQuoteUser();
        if (q.used) revert QuoteUsed();
        if (block.timestamp > q.expiry) revert QuoteExpired();
        q.used = true;

        FHE.allowTransient(q.premium, address(token));
        euint64 pulled = token.confidentialTransferFrom(msg.sender, address(this), q.premium);
        FHE.allowThis(pulled);
        FHE.allow(pulled, msg.sender);

        ebool paidInFull = FHE.eq(pulled, q.premium);
        FHE.allowThis(paidInFull);
        FHE.makePubliclyDecryptable(paidInFull);

        policyId = nextPolicyId++;
        _policies[policyId] = Policy({
            holder: msg.sender,
            quoteId: quoteId,
            cover: q.cover,
            premiumPaid: pulled,
            paidInFull: paidInFull,
            start: uint64(block.timestamp),
            expiry: uint64(block.timestamp) + POLICY_TERM,
            status: PolicyStatus.PendingPayment
        });
        emit PolicyPending(policyId, msg.sender, quoteId);
    }

    /// @notice ONE-transaction buy (v2 push model). The user calls
    ///         token.confidentialTransferAndCall(pool, encryptedPremium,
    ///         proof, abi.encode(quoteId)) — no mint/approve/wrap/setOperator
    ///         signatures from the user. The token moves
    ///         min(amount, balance) and calls this hook with the amount
    ///         actually moved. Paid-in-full is checked on ciphertexts exactly
    ///         as in buyPolicy; a short payment voids + refunds in
    ///         finalizeBuy (permissionless, run by a relayer so the user
    ///         never signs it). Returning an encrypted true accepts.
    /// @dev Only the settlement token may call this. Invalid quotes revert,
    ///      which unwinds the whole transfer — funds never strand here.
    function onConfidentialTransferReceived(
        address,
        address from,
        euint64 amount,
        bytes calldata data
    ) external nonReentrant returns (ebool) {
        if (msg.sender != address(token)) revert NotToken();
        uint256 quoteId = abi.decode(data, (uint256));
        Quote storage q = _quotes[quoteId];
        if (q.user == address(0)) revert QuoteNotFound();
        if (q.user != from) revert NotQuoteUser();
        if (q.used) revert QuoteUsed();
        if (block.timestamp > q.expiry) revert QuoteExpired();
        q.used = true;

        FHE.allowThis(amount);
        FHE.allow(amount, from);
        ebool paidInFull = FHE.eq(amount, q.premium);
        FHE.allowThis(paidInFull);
        FHE.makePubliclyDecryptable(paidInFull);

        uint256 policyId = nextPolicyId++;
        _policies[policyId] = Policy({
            holder: from,
            quoteId: quoteId,
            cover: q.cover,
            premiumPaid: amount,
            paidInFull: paidInFull,
            start: uint64(block.timestamp),
            expiry: uint64(block.timestamp) + POLICY_TERM,
            status: PolicyStatus.PendingPayment
        });
        emit PolicyPending(policyId, from, quoteId);
        // The token consumes this ebool in its refund leg
        // (FHE.select(success, 0, sent)), so it needs ACL on the handle —
        // without this grant the live ERC7984 token reverts ACLNotAllowed
        // (0x9de3392c) and the whole buy unwinds.
        ebool accepted = FHE.asEbool(true);
        FHE.allowTransient(accepted, address(token));
        return accepted;
    }

    /// @notice Activate (paid in full) or void+refund (short) a pending policy.
    ///         Anyone may submit the KMS-signed decryption; it cannot be forged.
    function finalizeBuy(
        uint256 policyId,
        bytes32[] calldata handles,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external nonReentrant {
        Policy storage p = _policies[policyId];
        if (p.holder == address(0)) revert PolicyNotFound();
        if (p.status != PolicyStatus.PendingPayment) revert WrongStatus();
        if (handles.length != 1 || handles[0] != ebool.unwrap(p.paidInFull)) revert SolvencyHandleMismatch();
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);
        bool paid = abi.decode(abiEncodedCleartexts, (bool));

        if (paid) {
            p.status = PolicyStatus.Active;
            _totalLiabilities = FHE.add(_totalLiabilities, p.cover);
            FHE.allowThis(_totalLiabilities);
            emit PolicyActivated(policyId);
        } else {
            p.status = PolicyStatus.Void;
            // Refund whatever was actually pulled (could be zero).
            FHE.allowTransient(p.premiumPaid, address(token));
            token.confidentialTransfer(p.holder, p.premiumPaid);
            emit PolicyVoided(policyId);
        }
    }

    // ------------------------------------------------------------------ claim

    /// @notice File a claim. Filing against a non-active/expired policy is
    ///         allowed but pays exactly zero (branchless), so claim outcomes
    ///         never leak through reverts. Duplicate claims on a paid policy
    ///         therefore pay 0 rather than double-paying.
    function fileClaim(uint256 policyId) external returns (uint256 claimId) {
        Policy storage p = _policies[policyId];
        if (p.holder == address(0)) revert PolicyNotFound();
        bool eligible = p.status == PolicyStatus.Active && block.timestamp <= p.expiry && msg.sender == p.holder;
        if (eligible) p.status = PolicyStatus.ClaimPending;

        claimId = nextClaimId++;
        _claims[claimId] = Claim({
            policyId: policyId,
            claimant: msg.sender,
            eligible: eligible,
            approvals: 0,
            executed: false,
            payout: FHE.asEuint64(0)
        });
        FHE.allowThis(_claims[claimId].payout);
        FHE.allow(_claims[claimId].payout, msg.sender);
        emit ClaimFiled(claimId, policyId, msg.sender);
    }

    /// @notice Jury approval of the trigger event (e.g. verified income
    ///         interruption). Jurors see no amounts. At threshold the payout
    ///         executes in the same transaction.
    function approveClaim(uint256 claimId) external nonReentrant {
        if (!isJuror(msg.sender)) revert NotJuror();
        Claim storage c = _claims[claimId];
        if (c.claimant == address(0)) revert ClaimNotFound();
        if (c.executed) revert WrongStatus();
        if (_jurorVoted[claimId][msg.sender]) revert AlreadyVoted();
        _jurorVoted[claimId][msg.sender] = true;
        c.approvals += 1;
        emit ClaimApproved(claimId, msg.sender, c.approvals);
        if (c.approvals >= JURY_THRESHOLD) _executeClaim(claimId);
    }

    function _executeClaim(uint256 claimId) internal {
        Claim storage c = _claims[claimId];
        Policy storage p = _policies[c.policyId];
        c.executed = true;

        // Branchless zero-pay for ineligible/duplicate claims.
        euint64 amount = FHE.select(FHE.asEbool(c.eligible), p.cover, FHE.asEuint64(0));
        FHE.allowTransient(amount, address(token));
        euint64 paid = token.confidentialTransfer(c.claimant, amount);
        FHE.allowThis(paid);
        FHE.allow(paid, c.claimant);
        c.payout = paid;

        if (c.eligible) {
            p.status = PolicyStatus.Paid;
            _totalLiabilities = FHE.sub(_totalLiabilities, p.cover);
            FHE.allowThis(_totalLiabilities);
        }
        emit ClaimExecuted(claimId, c.policyId);
    }

    // --------------------------------------------------------------- solvency

    /// @notice Compute solvent = (pool balance >= total liabilities) on
    ///         ciphertexts and make ONLY that boolean publicly decryptable.
    /// @return handle The ebool handle to public-decrypt off-chain, then pass
    ///         to finalizeSolvency with the KMS proof.
    function requestSolvencyCheck() external returns (bytes32 handle) {
        euint64 balance = token.confidentialBalanceOf(address(this));
        ebool solvent;
        if (FHE.isInitialized(balance)) {
            solvent = FHE.le(_totalLiabilities, balance);
        } else {
            solvent = FHE.eq(_totalLiabilities, uint64(0));
        }
        FHE.allowThis(solvent);
        FHE.makePubliclyDecryptable(solvent);
        _pendingSolvency = solvent;
        handle = ebool.unwrap(solvent);
        emit SolvencyRequested(handle);
    }

    /// @notice Record the verified solvency boolean on-chain. Anyone may call.
    function finalizeSolvency(
        bytes32[] calldata handles,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external {
        if (handles.length != 1 || handles[0] != ebool.unwrap(_pendingSolvency)) {
            revert SolvencyHandleMismatch();
        }
        FHE.checkSignatures(handles, abiEncodedCleartexts, decryptionProof);
        lastSolvent = abi.decode(abiEncodedCleartexts, (bool));
        lastSolvencyAt = uint64(block.timestamp);
        solvencyKnown = true;
        emit SolvencyFinalized(lastSolvent);
    }

    // ---------------------------------------------------------------- funding

    /// @notice Seed/top-up the mutual pool. Caller must setOperator(this) first.
    function fundPool(externalEuint64 encryptedAmount, bytes calldata inputProof) external nonReentrant {
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        FHE.allowTransient(amount, address(token));
        token.confidentialTransferFrom(msg.sender, address(this), amount);
        emit PoolFunded(msg.sender);
    }

    // ----------------------------------------------------------------- getters

    function getQuote(uint256 quoteId)
        external
        view
        returns (address user, euint64 premium, euint64 cover, uint64 expiry, bool used)
    {
        Quote storage q = _quotes[quoteId];
        return (q.user, q.premium, q.cover, q.expiry, q.used);
    }

    /// @notice The score handle exists as a commitment; no ACL grant exists for
    ///         it, so decryption attempts by anyone will fail at the KMS.
    function riskScoreHandle(uint256 quoteId) external view returns (euint64) {
        return _quotes[quoteId].riskScore;
    }

    function getPolicy(uint256 policyId)
        external
        view
        returns (
            address holder,
            uint256 quoteId,
            euint64 cover,
            euint64 premiumPaid,
            bytes32 paidInFullHandle,
            uint64 start,
            uint64 expiry,
            PolicyStatus status
        )
    {
        Policy storage p = _policies[policyId];
        return (
            p.holder,
            p.quoteId,
            p.cover,
            p.premiumPaid,
            ebool.unwrap(p.paidInFull),
            p.start,
            p.expiry,
            p.status
        );
    }

    function getClaim(uint256 claimId)
        external
        view
        returns (uint256 policyId, address claimant, bool eligible, uint8 approvals, bool executed, euint64 payout)
    {
        Claim storage c = _claims[claimId];
        return (c.policyId, c.claimant, c.eligible, c.approvals, c.executed, c.payout);
    }

    /// @notice Handle only; ACL is this contract alone, so nobody can decrypt
    ///         total liabilities. Solvency boolean is the only public output.
    function totalLiabilitiesHandle() external view returns (euint64) {
        return _totalLiabilities;
    }

    function pendingSolvencyHandle() external view returns (bytes32) {
        return ebool.unwrap(_pendingSolvency);
    }

    // ---------------------------------------------------------------- internal

    function _recover(bytes32 digest, bytes calldata sig) internal pure returns (address) {
        if (sig.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(sig.offset)
            s := calldataload(add(sig.offset, 32))
            v := byte(0, calldataload(add(sig.offset, 64)))
        }
        if (v < 27) v += 27;
        // Reject malleable signatures (high-s).
        if (uint256(s) > 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0) {
            return address(0);
        }
        bytes32 ethSigned = keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest));
        return ecrecover(ethSigned, v, r, s);
    }
}
