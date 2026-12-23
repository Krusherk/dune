// One-shot live run on BSC testnet: deploy CoverPool, seed pool + smoke user
// with wrapped cUSDCMock, then quote -> decrypt premium -> buy -> finalize ->
// solvency -> claim -> decrypt payout. Real relayer/KMS. Records every tx hash
// to deployments/bsc-testnet.json + deployments/smoke-bsc-testnet.json.
// Keys come from .env (gitignored, 0600); never print them.
import { ethers } from "ethers";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
// @ts-ignore - SDK subpath exports
import { createFhevmClient, initFhevmRuntime, setFhevmRuntimeConfig } from "@fhevm/sdk/ethers";
// @ts-ignore
import { bscTestnet, sepolia } from "@fhevm/sdk/chains";

// Minimal .env loader (no dotenv dependency).
for (const line of readFileSync(".env", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_0-9]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const U = 1_000_000n;
const FAR_FUTURE = 4_102_444_800;
const TOKEN = "0xbD875FBC6048461f703691793049Da082CeF9e78"; // cUSDCMock, official
const UNDERLYING = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC"; // USDCMock
const ATTESTOR = "0x5EF770010B50B002d89B408144370D312097129e";
const JUROR2 = "0x8d9D9c9fCEAE00858eC7DAB301f0102c7C33038e";
const JUROR3 = "0x83Ca0209B946504220A89878a3C3300584Af53fB";

const record: any = existsSync("deployments/smoke-bsc-testnet.json")
  ? JSON.parse(readFileSync("deployments/smoke-bsc-testnet.json", "utf8"))
  : { chainId: 97, startedAt: new Date().toISOString(), txs: {} };
function save() {
  mkdirSync("deployments", { recursive: true });
  writeFileSync("deployments/smoke-bsc-testnet.json", JSON.stringify(record, null, 2));
}
async function send(label: string, txPromise: Promise<any>) {
  const tx = await txPromise;
  console.log(label, tx.hash);
  const receipt = await tx.wait();
  record.txs[label] = { hash: tx.hash, gasUsed: receipt.gasUsed.toString(), status: receipt.status };
  save();
  if (receipt.status !== 1) throw new Error(`${label} reverted`);
  return receipt;
}

async function main() {
  const provider = new ethers.JsonRpcProvider("https://data-seed-prebsc-1-s1.bnbchain.org:8545", 97);
  const deployer = new ethers.Wallet(process.env.BSC_TESTNET_PRIVATE_KEY!, provider);
  const attestor = new ethers.Wallet(process.env.ATTESTOR_PRIVATE_KEY!, provider);
  const user = new ethers.Wallet(process.env.SMOKE_USER_PRIVATE_KEY!, provider);
  const juror2 = new ethers.Wallet(process.env.JUROR2_PRIVATE_KEY!, provider);
  console.log("deployer", deployer.address, ethers.formatEther(await provider.getBalance(deployer.address)), "tBNB");
  console.log("smoke user", user.address);
  record.deployer = deployer.address;
  record.smokeUser = user.address;
  record.balancesBefore = { deployer: (await provider.getBalance(deployer.address)).toString() };

  // ---- deploy (reuse if a previous run already deployed) ----
  let poolAddress: string;
  if (existsSync("deployments/bsc-testnet.json")) {
    poolAddress = JSON.parse(readFileSync("deployments/bsc-testnet.json", "utf8")).coverPool;
    console.log("reusing deployed CoverPool", poolAddress);
  } else {
    const artifact = JSON.parse(readFileSync("artifacts/contracts/CoverPool.sol/CoverPool.json", "utf8"));
    const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, deployer);
    const jurors = [deployer.address, JUROR2, JUROR3];
    const deployTx = await factory.getDeployTransaction(TOKEN, ATTESTOR, jurors);
    const sent = await deployer.sendTransaction(deployTx);
    console.log("deploy tx", sent.hash);
    const receipt = await sent.wait();
    poolAddress = receipt!.contractAddress!;
    record.txs.deploy = { hash: sent.hash, gasUsed: receipt!.gasUsed.toString(), status: receipt!.status };
    mkdirSync("deployments", { recursive: true });
    writeFileSync(
      "deployments/bsc-testnet.json",
      JSON.stringify(
        { chainId: 97, coverPool: poolAddress, token: TOKEN, underlying: UNDERLYING, attestor: ATTESTOR, jurors, deployTx: sent.hash, deployedAt: new Date().toISOString() },
        null, 2,
      ),
    );
    console.log("CoverPool", poolAddress);
  }
  record.coverPool = poolAddress;
  save();

  const poolAbi = JSON.parse(readFileSync("artifacts/contracts/CoverPool.sol/CoverPool.json", "utf8")).abi;
  const pool = new ethers.Contract(poolAddress, poolAbi, user);
  const token = new ethers.Contract(TOKEN, [
    "function setOperator(address,uint48)",
    "function wrap(address,uint256)",
    "function confidentialBalanceOf(address) view returns (bytes32)",
  ], deployer);
  const underlying = new ethers.Contract(UNDERLYING, [
    "function mint(address,uint256)",
    "function approve(address,uint256) returns (bool)",
    "function balanceOf(address) view returns (uint256)",
  ], deployer);

  // ---- gas splits: user runs 7 txs, juror2 runs 1 ----
  if ((await provider.getBalance(user.address)) < ethers.parseEther("0.001")) {
    await send("fundUserGas", deployer.sendTransaction({ to: user.address, value: ethers.parseEther("0.0015") }));
  }
  if ((await provider.getBalance(juror2.address)) < ethers.parseEther("0.0003")) {
    await send("fundJuror2Gas", deployer.sendTransaction({ to: juror2.address, value: ethers.parseEther("0.0005") }));
  }

  // ---- seed: mint USDCMock, wrap 500 to pool, 100 to smoke user ----
  if (!record.txs.wrapToPool) {
    await send("mintUnderlying", underlying.mint(deployer.address, 1000n * U));
    await send("approveWrapper", underlying.approve(TOKEN, 1000n * U));
    await send("wrapToPool", token.wrap(poolAddress, 500n * U));
    await send("wrapToUser", token.wrap(user.address, 100n * U));
  } else {
    console.log("already seeded, skipping mint/wrap");
  }

  // ---- FHE client ----
  setFhevmRuntimeConfig({});
  await initFhevmRuntime();
  // Chain 97 has no KMSGeneration; SDK requires keyVerification against an
  // Ethereum chain sharing the testnet relayer/gateway (Sepolia).
  const sepoliaProvider = new ethers.JsonRpcProvider("https://ethereum-sepolia-rpc.publicnode.com", 11155111);
  const fhevm = createFhevmClient({
    provider, chain: bscTestnet,
    options: { keyVerification: { chain: sepolia, client: sepoliaProvider } },
  });
  async function userDecrypt(handle: string, signer: ethers.Wallet) {
    const transportKeyPair = await fhevm.generateTransportKeyPair();
    const signedPermit = await fhevm.signDecryptionPermit({
      contractAddresses: [poolAddress],
      startTimestamp: Math.floor(Date.now() / 1000),
      durationSeconds: 7 * 24 * 3600,
      signerAddress: signer.address,
      transportKeyPair, signer,
    });
    const [value] = await fhevm.decryptValues({
      encryptedValues: [handle], contractAddress: poolAddress, transportKeyPair, signedPermit,
    });
    return value.value;
  }

  // ---- quote: all-zero answers, 100 cover -> tier1 premium 2 ----
  const { encryptedValues, inputProof } = await fhevm.encryptValues({
    values: [
      ...[0, 0, 0, 0, 0].map((value) => ({ type: "euint8", value })),
      { type: "euint64", value: 100n * U },
    ],
    contractAddress: poolAddress,
    userAddress: user.address,
  });
  const nonce = await pool.attestationNonce(user.address);
  const digest = await pool.attestationDigest(user.address, encryptedValues.slice(0, 5), encryptedValues[5], nonce, FAR_FUTURE);
  const sig = await attestor.signMessage(ethers.getBytes(digest));
  await send("quote", pool.quote(encryptedValues.slice(0, 5), encryptedValues[5], inputProof, FAR_FUTURE, sig));
  const quoteId = (await pool.nextQuoteId()) - 1n;
  const quote = await pool.getQuote(quoteId);
  const premium = await userDecrypt(quote[1], user);
  console.log("quoteId", quoteId.toString(), "premium decrypted (base units):", premium.toString());
  record.quoteId = quoteId.toString();
  record.premiumBaseUnits = premium.toString();

  // ---- buy + finalize ----
  await send("setOperator", (token.connect(user) as any).setOperator(poolAddress, FAR_FUTURE));
  await send("buyPolicy", pool.buyPolicy(quoteId));
  const policyId = (await pool.nextPolicyId()) - 1n;
  const policy = await pool.getPolicy(policyId);
  const paid = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [policy[4]] });
  console.log("paidInFull clear:", JSON.stringify(paid.clearValues ?? paid, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
  record.paidInFull = String(paid.clearValues[0].value);
  await send("finalizeBuy", pool.finalizeBuy(policyId,
    paid.checkSignaturesArgs.handlesList,
    paid.checkSignaturesArgs.abiEncodedCleartexts,
    paid.checkSignaturesArgs.decryptionProof));
  console.log("policy status after finalize:", (await pool.getPolicy(policyId))[7].toString(), "(2=Active)");
  record.policyId = policyId.toString();

  // ---- solvency ----
  await send("requestSolvency", pool.requestSolvencyCheck());
  const solvencyHandle = await pool.pendingSolvencyHandle();
  const solvency = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [solvencyHandle] });
  console.log("solvent clear:", JSON.stringify(solvency.clearValues ?? solvency, (_, v) => (typeof v === "bigint" ? v.toString() : v)));
  record.solvent = String(solvency.clearValues[0].value);
  await send("finalizeSolvency", pool.finalizeSolvency(
    solvency.checkSignaturesArgs.handlesList,
    solvency.checkSignaturesArgs.abiEncodedCleartexts,
    solvency.checkSignaturesArgs.decryptionProof));
  console.log("on-chain lastSolvent:", await pool.lastSolvent(), "known:", await pool.solvencyKnown());

  // ---- claim: file, juror1 (deployer) + juror2 approve -> payout executes ----
  await send("fileClaim", pool.fileClaim(policyId));
  const claimId = (await pool.nextClaimId()) - 1n;
  await send("approveClaimJuror1", (pool.connect(deployer) as any).approveClaim(claimId));
  await send("approveClaimJuror2Payout", (pool.connect(juror2) as any).approveClaim(claimId));
  const claim = await pool.getClaim(claimId);
  const payout = await userDecrypt(claim[5], user);
  console.log("claimId", claimId.toString(), "payout decrypted (base units):", payout.toString());
  record.claimId = claimId.toString();
  record.payoutBaseUnits = payout.toString();

  record.balancesAfter = {
    deployer: (await provider.getBalance(deployer.address)).toString(),
    user: (await provider.getBalance(user.address)).toString(),
    juror2: (await provider.getBalance(juror2.address)).toString(),
  };
  record.finishedAt = new Date().toISOString();
  save();
  console.log("balances after (tBNB): deployer", ethers.formatEther(BigInt(record.balancesAfter.deployer)),
    "user", ethers.formatEther(BigInt(record.balancesAfter.user)),
    "juror2", ethers.formatEther(BigInt(record.balancesAfter.juror2)));
  console.log("SMOKE OK");
  process.exit(0); // wasm threads otherwise hang the process
}

main().catch((e) => { console.error(e); save(); process.exit(1); });
