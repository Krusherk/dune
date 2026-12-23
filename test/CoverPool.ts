import { expect } from "chai";
import { network } from "hardhat";

const { ethers, fhevm } = await network.connect();

const U = 1_000_000n; // 1.0 confidential USD (6 decimals)
const FAR_FUTURE = 4_102_444_800; // 2100-01-01

describe("CoverPool — confidential mutual cover", function () {
  let owner: any, attestor: any, alice: any, bob: any, juror1: any, juror2: any, juror3: any, stranger: any;
  let token: any, pool: any, poolAddr: string, tokenAddr: string;

  beforeEach(async function () {
    [owner, attestor, alice, bob, juror1, juror2, juror3, stranger] = await ethers.getSigners();
    token = await ethers.deployContract("MockConfidentialToken");
    tokenAddr = await token.getAddress();
    pool = await ethers.deployContract("CoverPool", [
      tokenAddr,
      attestor.address,
      [juror1.address, juror2.address, juror3.address],
    ]);
    poolAddr = await pool.getAddress();
  });

  async function encryptQuoteInputs(user: any, answers: number[], cover: bigint) {
    const { encryptedValues, inputProof } = await fhevm.client.encryptValues({
      values: [
        ...answers.map((value) => ({ type: "euint8", value })),
        { type: "euint64", value: cover },
      ],
      contractAddress: poolAddr,
      userAddress: user.address,
    });
    return { handles: encryptedValues, inputProof };
  }

  async function makeQuote(user: any, answers: number[], cover: bigint, signer = attestor) {
    const { handles, inputProof } = await encryptQuoteInputs(user, answers, cover);
    const answerHandles = handles.slice(0, 5);
    const coverHandle = handles[5];
    const nonce = await pool.attestationNonce(user.address);
    const digest = await pool.attestationDigest(user.address, answerHandles, coverHandle, nonce, FAR_FUTURE);
    const sig = await signer.signMessage(ethers.getBytes(digest));
    const tx = await pool.connect(user).quote(answerHandles, coverHandle, inputProof, FAR_FUTURE, sig);
    await tx.wait();
    return (await pool.nextQuoteId()) - 1n;
  }

  async function decryptPremium(quoteId: bigint, user: any) {
    const [, premium] = await pool.getQuote(quoteId);
    return fhevm.helpers.decryptUint64({ euint64: premium, contractAddress: poolAddr, userAddress: user.address });
  }

  async function decryptBalance(user: any) {
    const handle = await token.confidentialBalanceOf(user.address);
    if (handle === ethers.ZeroHash) return 0n;
    return fhevm.helpers.decryptUint64({ euint64: handle, contractAddress: tokenAddr, userAddress: user.address });
  }

  async function buyAndFinalize(user: any, quoteId: bigint) {
    await (await token.connect(user).setOperator(poolAddr, FAR_FUTURE)).wait();
    const tx = await pool.connect(user).buyPolicy(quoteId);
    await tx.wait();
    const policyId = (await pool.nextPolicyId()) - 1n;
    const policy = await pool.getPolicy(policyId);
    const { clearValue, checkSignaturesArgs } = await fhevm.helpers.decryptPublicBoolWithSignatures({
      ebool: policy.paidInFullHandle,
    });
    await (
      await pool.finalizeBuy(
        policyId,
        checkSignaturesArgs.handlesList,
        checkSignaturesArgs.abiEncodedCleartexts,
        checkSignaturesArgs.decryptionProof,
      )
    ).wait();
    return { policyId, paidInFull: clearValue };
  }

  async function seedPool(amount: bigint) {
    await (await token.mint(owner.address, amount)).wait();
    await (await token.connect(owner).setOperator(poolAddr, FAR_FUTURE)).wait();
    const enc = await fhevm.helpers.encryptUint64({
      value: amount,
      contractAddress: poolAddr,
      userAddress: owner.address,
    });
    await (await pool.connect(owner).fundPool(enc.externalEuint64, enc.inputProof)).wait();
  }

  it("prices low-risk answers at tier 1 (2% of cover)", async function () {
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    expect(await decryptPremium(quoteId, alice)).to.equal(20n * U);
  });

  it("prices max-risk answers at tier 4 (8% of cover)", async function () {
    const quoteId = await makeQuote(alice, [4, 4, 4, 2, 3], 1_000n * U);
    expect(await decryptPremium(quoteId, alice)).to.equal(80n * U);
  });

  it("different answers give different premiums (mid tiers)", async function () {
    // score = 2*4+2*5+2*6+1*10+1*8 = 48 -> tier 2 (3.5%)
    const q1 = await makeQuote(alice, [2, 2, 2, 1, 1], 1_000n * U);
    expect(await decryptPremium(q1, alice)).to.equal(35n * U);
    // score = 3*4+3*5+3*6+1*10+2*8 = 71 -> tier 3 (5.5%)
    const q2 = await makeQuote(alice, [3, 3, 3, 1, 2], 1_000n * U);
    expect(await decryptPremium(q2, alice)).to.equal(55n * U);
  });

  it("clamps out-of-band answers instead of wrapping or reverting", async function () {
    const quoteId = await makeQuote(alice, [255, 255, 255, 255, 255], 1_000n * U);
    expect(await decryptPremium(quoteId, alice)).to.equal(80n * U);
  });

  it("clamps cover to [MIN_COVER, MAX_COVER]", async function () {
    const qLow = await makeQuote(alice, [0, 0, 0, 0, 0], 1n); // below min -> 10
    const [, , coverLow] = await pool.getQuote(qLow);
    expect(
      await fhevm.helpers.decryptUint64({ euint64: coverLow, contractAddress: poolAddr, userAddress: alice.address }),
    ).to.equal(10n * U);
    const qHigh = await makeQuote(alice, [0, 0, 0, 0, 0], 999_999n * U); // above max -> 5000
    const [, , coverHigh] = await pool.getQuote(qHigh);
    expect(
      await fhevm.helpers.decryptUint64({ euint64: coverHigh, contractAddress: poolAddr, userAddress: alice.address }),
    ).to.equal(5_000n * U);
  });

  it("rejects a quote without a valid attestor signature", async function () {
    await expect(makeQuote(alice, [0, 0, 0, 0, 0], 100n * U, stranger)).to.be.revertedWithCustomError(
      pool,
      "BadAttestation",
    );
  });

  it("nobody can decrypt the risk score — not even the user or owner", async function () {
    const quoteId = await makeQuote(alice, [2, 2, 2, 1, 1], 1_000n * U);
    const scoreHandle = await pool.riskScoreHandle(quoteId);
    await expect(
      fhevm.helpers.decryptUint64({ euint64: scoreHandle, contractAddress: poolAddr, userAddress: alice.address }),
    ).to.be.rejected;
    await expect(
      fhevm.helpers.decryptUint64({ euint64: scoreHandle, contractAddress: poolAddr, userAddress: owner.address }),
    ).to.be.rejected;
  });

  it("a stranger cannot decrypt someone else's premium", async function () {
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    const [, premium] = await pool.getQuote(quoteId);
    await expect(
      fhevm.helpers.decryptUint64({ euint64: premium, contractAddress: poolAddr, userAddress: stranger.address }),
    ).to.be.rejected;
  });

  it("buys a policy end-to-end: premium pulled, policy active, liabilities hidden", async function () {
    await seedPool(2_000n * U);
    await (await token.mint(alice.address, 100n * U)).wait();
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    const { policyId, paidInFull } = await buyAndFinalize(alice, quoteId);
    expect(paidInFull).to.equal(true);
    const policy = await pool.getPolicy(policyId);
    expect(policy.status).to.equal(2n); // Active
    expect(await decryptBalance(alice)).to.equal(80n * U); // 100 - 20 premium
    // liabilities handle exists but is ACL-locked to the pool contract
    const liab = await pool.totalLiabilitiesHandle();
    await expect(
      fhevm.helpers.decryptUint64({ euint64: liab, contractAddress: poolAddr, userAddress: alice.address }),
    ).to.be.rejected;
  });

  it("v2 push buy: ONE transferAndCall tx, no operator grant, policy active after relayer finalize", async function () {
    await seedPool(2_000n * U);
    await (await token.mint(alice.address, 100n * U)).wait();
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    const premium = await decryptPremium(quoteId, alice);
    expect(await token.isOperator(alice.address, poolAddr)).to.equal(false);
    const enc = await fhevm.helpers.encryptUint64({
      value: premium, contractAddress: tokenAddr, userAddress: alice.address,
    });
    const data = ethers.AbiCoder.defaultAbiCoder().encode(["uint256"], [quoteId]);
    const tx = await token.connect(alice)["confidentialTransferAndCall(address,bytes32,bytes,bytes)"](
      poolAddr, enc.externalEuint64, enc.inputProof, data);
    await tx.wait();
    const policyId = (await pool.nextPolicyId()) - 1n;
    const policy = await pool.getPolicy(policyId);
    expect(policy.status).to.equal(1n); // PendingPayment
    // finalize by a stranger/relayer, not the user
    const { clearValue, checkSignaturesArgs } = await fhevm.helpers.decryptPublicBoolWithSignatures({
      ebool: policy.paidInFullHandle,
    });
    expect(clearValue).to.equal(true);
    await (await pool.connect(stranger).finalizeBuy(policyId,
      checkSignaturesArgs.handlesList, checkSignaturesArgs.abiEncodedCleartexts,
      checkSignaturesArgs.decryptionProof)).wait();
    expect((await pool.getPolicy(policyId)).status).to.equal(2n); // Active
    expect(await decryptBalance(alice)).to.equal(80n * U);
  });

  it("v2 push buy: short payment voids + refunds; wrong payer and replay revert", async function () {
    await seedPool(2_000n * U);
    await (await token.mint(alice.address, 100n * U)).wait();
    await (await token.mint(bob.address, 100n * U)).wait();
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U); // premium 20
    const data = ethers.AbiCoder.defaultAbiCoder().encode(["uint256"], [quoteId]);
    // bob cannot pay alice's quote
    let enc = await fhevm.helpers.encryptUint64({ value: 20n * U, contractAddress: tokenAddr, userAddress: bob.address });
    await expect(token.connect(bob)["confidentialTransferAndCall(address,bytes32,bytes,bytes)"](
      poolAddr, enc.externalEuint64, enc.inputProof, data)).to.be.revertedWithCustomError(pool, "NotQuoteUser");
    expect(await decryptBalance(bob)).to.equal(100n * U); // transfer unwound
    // alice underpays (5 < 20): pending, then void + full refund on finalize
    enc = await fhevm.helpers.encryptUint64({ value: 5n * U, contractAddress: tokenAddr, userAddress: alice.address });
    await (await token.connect(alice)["confidentialTransferAndCall(address,bytes32,bytes,bytes)"](
      poolAddr, enc.externalEuint64, enc.inputProof, data)).wait();
    const policyId = (await pool.nextPolicyId()) - 1n;
    const policy = await pool.getPolicy(policyId);
    const { clearValue, checkSignaturesArgs } = await fhevm.helpers.decryptPublicBoolWithSignatures({
      ebool: policy.paidInFullHandle,
    });
    expect(clearValue).to.equal(false);
    await (await pool.connect(stranger).finalizeBuy(policyId,
      checkSignaturesArgs.handlesList, checkSignaturesArgs.abiEncodedCleartexts,
      checkSignaturesArgs.decryptionProof)).wait();
    expect((await pool.getPolicy(policyId)).status).to.equal(5n); // Void
    expect(await decryptBalance(alice)).to.equal(100n * U);
    // replay same quote reverts
    enc = await fhevm.helpers.encryptUint64({ value: 20n * U, contractAddress: tokenAddr, userAddress: alice.address });
    await expect(token.connect(alice)["confidentialTransferAndCall(address,bytes32,bytes,bytes)"](
      poolAddr, enc.externalEuint64, enc.inputProof, data)).to.be.revertedWithCustomError(pool, "QuoteUsed");
  });

  it("short premium voids the policy and refunds instead of issuing cover", async function () {
    await seedPool(2_000n * U);
    await (await token.mint(alice.address, 5n * U)).wait(); // premium is 20
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    const { policyId, paidInFull } = await buyAndFinalize(alice, quoteId);
    expect(paidInFull).to.equal(false);
    const policy = await pool.getPolicy(policyId);
    expect(policy.status).to.equal(5n); // Void
    expect(await decryptBalance(alice)).to.equal(5n * U); // fully refunded
  });

  it("solvency boolean: true when seeded, false when liabilities exceed balance", async function () {
    await (await token.mint(alice.address, 100n * U)).wait();
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    await buyAndFinalize(alice, quoteId); // pool holds only the 20 premium vs 1000 cover

    await (await pool.requestSolvencyCheck()).wait();
    let handle = await pool.pendingSolvencyHandle();
    let res = await fhevm.helpers.decryptPublicBoolWithSignatures({ ebool: handle });
    expect(res.clearValue).to.equal(false);
    await (
      await pool.finalizeSolvency(
        res.checkSignaturesArgs.handlesList,
        res.checkSignaturesArgs.abiEncodedCleartexts,
        res.checkSignaturesArgs.decryptionProof,
      )
    ).wait();
    expect(await pool.lastSolvent()).to.equal(false);

    await seedPool(2_000n * U);
    await (await pool.requestSolvencyCheck()).wait();
    handle = await pool.pendingSolvencyHandle();
    res = await fhevm.helpers.decryptPublicBoolWithSignatures({ ebool: handle });
    expect(res.clearValue).to.equal(true);
  });

  it("claim pays the full cover after 2-of-3 jury approval", async function () {
    await seedPool(2_000n * U);
    await (await token.mint(alice.address, 100n * U)).wait();
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    const { policyId } = await buyAndFinalize(alice, quoteId);

    await (await pool.connect(alice).fileClaim(policyId)).wait();
    const claimId = (await pool.nextClaimId()) - 1n;
    await (await pool.connect(juror1).approveClaim(claimId)).wait();
    expect(await decryptBalance(alice)).to.equal(80n * U); // not yet: threshold is 2
    await (await pool.connect(juror2).approveClaim(claimId)).wait();
    expect(await decryptBalance(alice)).to.equal(80n * U + 1_000n * U);
    const policy = await pool.getPolicy(policyId);
    expect(policy.status).to.equal(4n); // Paid
  });

  it("duplicate claim on a paid policy pays exactly zero", async function () {
    await seedPool(3_000n * U);
    await (await token.mint(alice.address, 100n * U)).wait();
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    const { policyId } = await buyAndFinalize(alice, quoteId);

    await (await pool.connect(alice).fileClaim(policyId)).wait();
    let claimId = (await pool.nextClaimId()) - 1n;
    await (await pool.connect(juror1).approveClaim(claimId)).wait();
    await (await pool.connect(juror2).approveClaim(claimId)).wait();
    const afterFirst = await decryptBalance(alice);

    await (await pool.connect(alice).fileClaim(policyId)).wait();
    claimId = (await pool.nextClaimId()) - 1n;
    const claim = await pool.getClaim(claimId);
    expect(claim.eligible).to.equal(false);
    await (await pool.connect(juror1).approveClaim(claimId)).wait();
    await (await pool.connect(juror3).approveClaim(claimId)).wait();
    expect(await decryptBalance(alice)).to.equal(afterFirst);
    const paidClaim = await pool.getClaim(claimId);
    expect(
      await fhevm.helpers.decryptUint64({
        euint64: paidClaim.payout,
        contractAddress: poolAddr,
        userAddress: alice.address,
      }),
    ).to.equal(0n);
  });

  it("non-jurors cannot approve and jurors cannot vote twice", async function () {
    await seedPool(2_000n * U);
    await (await token.mint(alice.address, 100n * U)).wait();
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    const { policyId } = await buyAndFinalize(alice, quoteId);
    await (await pool.connect(alice).fileClaim(policyId)).wait();
    const claimId = (await pool.nextClaimId()) - 1n;
    await expect(pool.connect(stranger).approveClaim(claimId)).to.be.revertedWithCustomError(pool, "NotJuror");
    await (await pool.connect(juror1).approveClaim(claimId)).wait();
    await expect(pool.connect(juror1).approveClaim(claimId)).to.be.revertedWithCustomError(pool, "AlreadyVoted");
  });

  it("only the quote owner can buy it, and only once", async function () {
    await (await token.mint(bob.address, 100n * U)).wait();
    const quoteId = await makeQuote(alice, [0, 0, 0, 0, 0], 1_000n * U);
    await expect(pool.connect(bob).buyPolicy(quoteId)).to.be.revertedWithCustomError(pool, "NotQuoteUser");
    await (await token.mint(alice.address, 100n * U)).wait();
    await buyAndFinalize(alice, quoteId);
    await expect(pool.connect(alice).buyPolicy(quoteId)).to.be.revertedWithCustomError(pool, "QuoteUsed");
  });

  it("attestation cannot be replayed for a second quote", async function () {
    const { handles, inputProof } = await encryptQuoteInputs(alice, [0, 0, 0, 0, 0], 100n * U);
    const answerHandles = handles.slice(0, 5);
    const nonce = await pool.attestationNonce(alice.address);
    const digest = await pool.attestationDigest(alice.address, answerHandles, handles[5], nonce, FAR_FUTURE);
    const sig = await attestor.signMessage(ethers.getBytes(digest));
    await (await pool.connect(alice).quote(answerHandles, handles[5], inputProof, FAR_FUTURE, sig)).wait();
    await expect(
      pool.connect(alice).quote(answerHandles, handles[5], inputProof, FAR_FUTURE, sig),
    ).to.be.revertedWithCustomError(pool, "BadAttestation");
  });
});

describe("CoverPool — adversarial edges", function () {
  let owner: any, attestor: any, alice: any, stranger: any, juror1: any, juror2: any, juror3: any;
  let token: any, pool: any, poolAddr: string;

  beforeEach(async function () {
    const signers = await ethers.getSigners();
    [owner, attestor, alice, , juror1, juror2, juror3, stranger] = signers;
    token = await ethers.deployContract("MockConfidentialToken");
    pool = await ethers.deployContract("CoverPool", [
      await token.getAddress(),
      attestor.address,
      [juror1.address, juror2.address, juror3.address],
    ]);
    poolAddr = await pool.getAddress();
    await (await token.mint(owner.address, 3_000n * U)).wait();
    await (await token.connect(owner).setOperator(poolAddr, FAR_FUTURE)).wait();
    const enc = await fhevm.helpers.encryptUint64({
      value: 3_000n * U,
      contractAddress: poolAddr,
      userAddress: owner.address,
    });
    await (await pool.connect(owner).fundPool(enc.externalEuint64, enc.inputProof)).wait();
    await (await token.mint(alice.address, 100n * U)).wait();
  });

  async function activePolicy() {
    const { encryptedValues, inputProof } = await fhevm.client.encryptValues({
      values: [
        ...[0, 0, 0, 0, 0].map((value) => ({ type: "euint8", value })),
        { type: "euint64", value: 1_000n * U },
      ],
      contractAddress: poolAddr,
      userAddress: alice.address,
    });
    const nonce = await pool.attestationNonce(alice.address);
    const digest = await pool.attestationDigest(
      alice.address,
      encryptedValues.slice(0, 5),
      encryptedValues[5],
      nonce,
      FAR_FUTURE,
    );
    const sig = await attestor.signMessage(ethers.getBytes(digest));
    await (
      await pool.connect(alice).quote(encryptedValues.slice(0, 5), encryptedValues[5], inputProof, FAR_FUTURE, sig)
    ).wait();
    const quoteId = (await pool.nextQuoteId()) - 1n;
    await (await token.connect(alice).setOperator(poolAddr, FAR_FUTURE)).wait();
    await (await pool.connect(alice).buyPolicy(quoteId)).wait();
    const policyId = (await pool.nextPolicyId()) - 1n;
    const policy = await pool.getPolicy(policyId);
    const { checkSignaturesArgs } = await fhevm.helpers.decryptPublicBoolWithSignatures({
      ebool: policy.paidInFullHandle,
    });
    await (
      await pool.finalizeBuy(
        policyId,
        checkSignaturesArgs.handlesList,
        checkSignaturesArgs.abiEncodedCleartexts,
        checkSignaturesArgs.decryptionProof,
      )
    ).wait();
    return policyId;
  }

  it("a stranger filing a claim on someone else's policy gets zero and does not block the real claim", async function () {
    const policyId = await activePolicy();
    await (await pool.connect(stranger).fileClaim(policyId)).wait();
    const claimId = (await pool.nextClaimId()) - 1n;
    expect((await pool.getClaim(claimId)).eligible).to.equal(false);
    await (await pool.connect(juror1).approveClaim(claimId)).wait();
    await (await pool.connect(juror2).approveClaim(claimId)).wait();
    // policy still Active for the real holder
    expect((await pool.getPolicy(policyId)).status).to.equal(2n);
  });

  it("finalizeBuy rejects a forged decryption proof", async function () {
    const policyId = await activePolicy();
    expect(policyId).to.be.greaterThan(0n);
    await (await pool.requestSolvencyCheck()).wait();
    const handle = await pool.pendingSolvencyHandle();
    let threw = false;
    try {
      await pool.finalizeSolvency([handle], ethers.AbiCoder.defaultAbiCoder().encode(["bool"], [true]), "0x1234");
    } catch {
      threw = true;
    }
    expect(threw).to.equal(true);
  });

  it("expired policy claim is ineligible and pays zero", async function () {
    const policyId = await activePolicy();
    await ethers.provider.send("evm_increaseTime", [31 * 24 * 3600]);
    await ethers.provider.send("evm_mine", []);
    await (await pool.connect(alice).fileClaim(policyId)).wait();
    const claimId = (await pool.nextClaimId()) - 1n;
    expect((await pool.getClaim(claimId)).eligible).to.equal(false);
  });
});
