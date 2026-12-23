// End-to-end smoke on BSC testnet: quote -> decrypt premium -> buy ->
// finalize -> solvency -> claim -> payout decrypt. Real relayer, real KMS.
// Prereqs: CoverPool deployed (deployments/bsc-testnet.json), deployer/user/
// jurors funded with tBNB, smoke user + pool funded with cUSDCMock
// (wrap USDCMock first — see docs/RESEARCH.md), .env keys present.
import { ethers } from "ethers";
import { readFileSync } from "node:fs";
// @ts-ignore - SDK subpath exports
import { createFhevmClient, initFhevmRuntime, setFhevmRuntimeConfig } from "@fhevm/sdk/ethers";
// @ts-ignore
import { bscTestnet, sepolia } from "@fhevm/sdk/chains";

const U = 1_000_000n;
const FAR_FUTURE = 4_102_444_800;

function env(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing ${name} in .env`);
  return v;
}

async function main() {
  const deployment = JSON.parse(readFileSync("deployments/bsc-testnet.json", "utf8"));
  const provider = new ethers.JsonRpcProvider(
    process.env.BSC_TESTNET_RPC_URL ?? "https://data-seed-prebsc-1-s1.binance.org:8545",
    97,
  );
  const deployer = new ethers.Wallet(env("BSC_TESTNET_PRIVATE_KEY"), provider);
  const attestor = new ethers.Wallet(env("ATTESTOR_PRIVATE_KEY"), provider);
  const user = new ethers.Wallet(env("SMOKE_USER_PRIVATE_KEY"), provider);
  const juror2 = new ethers.Wallet(env("JUROR2_PRIVATE_KEY"), provider);
  const juror3 = new ethers.Wallet(env("JUROR3_PRIVATE_KEY"), provider);

  const poolAbi = JSON.parse(readFileSync("artifacts/contracts/CoverPool.sol/CoverPool.json", "utf8")).abi;
  const pool = new ethers.Contract(deployment.coverPool, poolAbi, user);
  const tokenAbi = [
    "function setOperator(address,uint48)",
    "function confidentialBalanceOf(address) view returns (bytes32)",
  ];
  const token = new ethers.Contract(deployment.token, tokenAbi, user);

  setFhevmRuntimeConfig({});
  await initFhevmRuntime();
  const sepoliaProvider = new ethers.JsonRpcProvider("https://ethereum-sepolia-rpc.publicnode.com", 11155111);
  const fhevm = createFhevmClient({
    provider, chain: bscTestnet,
    options: { keyVerification: { chain: sepolia, client: sepoliaProvider } },
  });

  async function userDecrypt(handle: string, contractAddress: string, signer: ethers.Wallet) {
    const transportKeyPair = await fhevm.generateTransportKeyPair();
    const signedPermit = await fhevm.signDecryptionPermit({
      contractAddresses: [contractAddress],
      startTimestamp: Math.floor(Date.now() / 1000),
      durationSeconds: 7 * 24 * 3600,
      signerAddress: signer.address,
      transportKeyPair,
      signer,
    });
    const [value] = await fhevm.decryptValues({
      encryptedValues: [handle],
      contractAddress,
      transportKeyPair,
      signedPermit,
    });
    return value.value;
  }

  // 1. Quote: low-risk answers, 100 cUSD cover -> premium should be 2.
  const { encryptedValues, inputProof } = await fhevm.encryptValues({
    values: [
      ...[0, 0, 0, 0, 0].map((value) => ({ type: "euint8", value })),
      { type: "euint64", value: 100n * U },
    ],
    contractAddress: deployment.coverPool,
    userAddress: user.address,
  });
  const nonce = await pool.attestationNonce(user.address);
  const digest = await pool.attestationDigest(
    user.address,
    encryptedValues.slice(0, 5),
    encryptedValues[5],
    nonce,
    FAR_FUTURE,
  );
  const sig = await attestor.signMessage(ethers.getBytes(digest));
  let tx = await pool.quote(encryptedValues.slice(0, 5), encryptedValues[5], inputProof, FAR_FUTURE, sig);
  console.log("quote tx", tx.hash);
  await tx.wait();
  const quoteId = (await pool.nextQuoteId()) - 1n;
  const [, premiumHandle] = await pool.getQuote(quoteId);
  console.log("premium decrypted by user:", await userDecrypt(premiumHandle, deployment.coverPool, user));

  // 2. Buy + finalize.
  await (await token.setOperator(deployment.coverPool, FAR_FUTURE)).wait();
  tx = await pool.buyPolicy(quoteId);
  console.log("buy tx", tx.hash);
  await tx.wait();
  const policyId = (await pool.nextPolicyId()) - 1n;
  const policy = await pool.getPolicy(policyId);
  const paid = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [policy.paidInFullHandle] });
  console.log("paidInFull:", paid.clearValues ?? paid);
  tx = await pool.finalizeBuy(
    policyId,
    paid.checkSignaturesArgs.handlesList,
    paid.checkSignaturesArgs.abiEncodedCleartexts,
    paid.checkSignaturesArgs.decryptionProof,
  );
  console.log("finalizeBuy tx", tx.hash);
  await tx.wait();

  // 3. Solvency.
  tx = await pool.requestSolvencyCheck();
  await tx.wait();
  const solvencyHandle = await pool.pendingSolvencyHandle();
  const solvency = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [solvencyHandle] });
  console.log("solvent:", solvency.clearValues ?? solvency);
  tx = await pool.finalizeSolvency(
    solvency.checkSignaturesArgs.handlesList,
    solvency.checkSignaturesArgs.abiEncodedCleartexts,
    solvency.checkSignaturesArgs.decryptionProof,
  );
  console.log("finalizeSolvency tx", tx.hash);
  await tx.wait();

  // 4. Claim: file + 2 jury approvals (juror1 = deployer by default).
  tx = await pool.fileClaim(policyId);
  await tx.wait();
  const claimId = (await pool.nextClaimId()) - 1n;
  await (await pool.connect(deployer).approveClaim(claimId)).wait();
  tx = await pool.connect(juror2).approveClaim(claimId);
  console.log("claim payout tx", tx.hash);
  await tx.wait();
  const claim = await pool.getClaim(claimId);
  console.log("payout decrypted by claimant:", await userDecrypt(claim.payout, deployment.coverPool, user));
  void juror3;
  console.log("SMOKE OK");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
