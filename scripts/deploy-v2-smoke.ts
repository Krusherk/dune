// CoverPool v2: deploy + seed + live smoke of the ONE-tx push buy.
// User signatures counted: quote tx (1) + decrypt permit (1 free) +
// transferAndCall buy tx (1). Faucet funding + finalize are relayer-signed.
// Keys from .env (gitignored); never print them.
import { ethers } from "ethers";
import { readFileSync, writeFileSync } from "node:fs";
// @ts-ignore
import { createFhevmClient, initFhevmRuntime, setFhevmRuntimeConfig } from "@fhevm/sdk/ethers";
// @ts-ignore
import { bscTestnet, sepolia } from "@fhevm/sdk/chains";

for (const line of readFileSync(".env", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_0-9]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const U = 1_000_000n;
const TOKEN = "0xbD875FBC6048461f703691793049Da082CeF9e78";
const UNDERLYING = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
const RPCS = [
  "https://bsc-testnet-dataseed.bnbchain.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
  "https://bsc-testnet-rpc.publicnode.com",
];

async function connect() {
  for (const rpc of RPCS) {
    try {
      const p = new ethers.JsonRpcProvider(rpc, 97);
      await p.getBlockNumber();
      console.log("RPC ok:", rpc);
      return p;
    } catch { console.log("RPC down:", rpc); }
  }
  throw new Error("All BSC testnet RPCs unreachable");
}

async function main() {
  const provider = await connect();
  const deployer = new ethers.Wallet(process.env.BSC_TESTNET_PRIVATE_KEY!, provider);
  const attestor = new ethers.Wallet(process.env.ATTESTOR_PRIVATE_KEY!, provider);
  const user = new ethers.Wallet(process.env.SMOKE_USER_PRIVATE_KEY!, provider);
  const jurors = [deployer.address,
    new ethers.Wallet(process.env.JUROR2_PRIVATE_KEY!).address,
    new ethers.Wallet(process.env.JUROR3_PRIVATE_KEY!).address];
  console.log("deployer", deployer.address, ethers.formatEther(await provider.getBalance(deployer.address)));
  console.log("attestor/relayer", attestor.address, ethers.formatEther(await provider.getBalance(attestor.address)));
  console.log("smoke user", user.address, ethers.formatEther(await provider.getBalance(user.address)));

  const txs: Record<string, string> = {};
  async function send(label: string, p: Promise<any>) {
    const tx = await p; const r = await tx.wait();
    if (r.status !== 1) throw new Error(label + " reverted");
    txs[label] = tx.hash; console.log(label, tx.hash, "gas", r.gasUsed.toString());
    return r;
  }

  // fund relayer + user gas if needed
  if ((await provider.getBalance(attestor.address)) < ethers.parseEther("0.005"))
    await send("fundRelayerGas", deployer.sendTransaction({ to: attestor.address, value: ethers.parseEther("0.01") }));
  if ((await provider.getBalance(user.address)) < ethers.parseEther("0.002"))
    await send("fundUserGas", deployer.sendTransaction({ to: user.address, value: ethers.parseEther("0.003") }));

  // deploy v2
  const artifact = JSON.parse(readFileSync("artifacts/contracts/CoverPool.sol/CoverPool.json", "utf8"));
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, deployer);
  const poolContract: any = await factory.deploy(TOKEN, attestor.address, jurors);
  const deployReceipt = await poolContract.deploymentTransaction().wait();
  const poolAddress = await poolContract.getAddress();
  txs.deployV2 = deployReceipt.hash;
  console.log("CoverPool v2:", poolAddress, "deploy gas", deployReceipt.gasUsed.toString());

  const pool = new ethers.Contract(poolAddress, artifact.abi, user);
  const under = new ethers.Contract(UNDERLYING, [
    "function mint(address,uint256)", "function approve(address,uint256) returns (bool)",
    "function allowance(address,address) view returns (uint256)"], attestor);
  const token = new ethers.Contract(TOKEN, [
    "function wrap(address,uint256) returns (bytes32)",
    "function confidentialTransferAndCall(address,bytes32,bytes,bytes) returns (bytes32)",
    "function isOperator(address,address) view returns (bool)"], attestor);

  // seed pool 500 + faucet user 500 (relayer-signed, fixed amounts)
  await send("relayerMint", under.mint(attestor.address, 1000n * U));
  if ((await under.allowance(attestor.address, TOKEN)) < 1000n * U)
    await send("relayerApprove", under.approve(TOKEN, 1000n * U));
  await send("seedPool500", token.wrap(poolAddress, 500n * U));
  await send("faucetUser500", token.wrap(user.address, 500n * U));

  // FHE client
  setFhevmRuntimeConfig({});
  await initFhevmRuntime();
  const sepoliaProvider = new ethers.JsonRpcProvider("https://ethereum-sepolia-rpc.publicnode.com", 11155111);
  const fhevm = createFhevmClient({ provider, chain: bscTestnet,
    options: { keyVerification: { chain: sepolia, client: sepoliaProvider } } });

  // USER SIGNATURE 1: quote tx
  const { encryptedValues, inputProof } = await fhevm.encryptValues({
    values: [...[0,0,0,0,0].map((value) => ({ type: "euint8", value })),
             { type: "euint64", value: 100n * U }],
    contractAddress: poolAddress, userAddress: user.address });
  const expiry = Math.floor(Date.now() / 1000) + 3600;
  const nonce = await pool.attestationNonce(user.address);
  const digest = await pool.attestationDigest(user.address, encryptedValues.slice(0,5), encryptedValues[5], nonce, expiry);
  const sig = await attestor.signMessage(ethers.getBytes(digest));
  await send("userQuoteTx", pool.quote(encryptedValues.slice(0,5), encryptedValues[5], inputProof, expiry, sig));
  const quoteId = (await pool.nextQuoteId()) - 1n;

  // USER SIGNATURE 2: free decrypt permit
  const q = await pool.getQuote(quoteId);
  const transportKeyPair = await fhevm.generateTransportKeyPair();
  const signedPermit = await fhevm.signDecryptionPermit({
    contractAddresses: [poolAddress], startTimestamp: Math.floor(Date.now()/1000),
    durationSeconds: 86400, signerAddress: user.address, transportKeyPair, signer: user });
  const [premiumVal] = await fhevm.decryptValues({
    encryptedValues: [q[1]], contractAddress: poolAddress, transportKeyPair, signedPermit });
  const premium = premiumVal.value as bigint;
  console.log("premium decrypted:", premium.toString());

  // USER SIGNATURE 3: ONE buy tx (push payment + callback)
  console.log("operator granted?", await token.isOperator(user.address, poolAddress));
  const encAmt = await fhevm.encryptValues({
    values: [{ type: "euint64", value: premium }],
    contractAddress: TOKEN, userAddress: user.address });
  const data = ethers.AbiCoder.defaultAbiCoder().encode(["uint256"], [quoteId]);
  const userToken = token.connect(user) as any;
  await send("userBuyOneTx", userToken["confidentialTransferAndCall(address,bytes32,bytes,bytes)"](
    poolAddress, encAmt.encryptedValues[0], encAmt.inputProof, data));
  const policyId = (await pool.nextPolicyId()) - 1n;
  let policy = await pool.getPolicy(policyId);
  console.log("policy", policyId.toString(), "status", policy[7].toString(), "(1=PendingPayment)");

  // RELAYER: finalize (user signs nothing)
  const paid = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [policy[4]] });
  console.log("paidInFull:", String(paid.clearValues[0].value));
  await send("relayerFinalize", (pool.connect(attestor) as any).finalizeBuy(policyId,
    paid.checkSignaturesArgs.handlesList, paid.checkSignaturesArgs.abiEncodedCleartexts,
    paid.checkSignaturesArgs.decryptionProof));
  policy = await pool.getPolicy(policyId);
  console.log("policy status after finalize:", policy[7].toString(), "(2=Active)");

  const record = { chainId: 97, coverPool: poolAddress, token: TOKEN, underlying: UNDERLYING,
    attestor: attestor.address, jurors, deployTx: txs.deployV2,
    deployedAt: new Date().toISOString(), version: 2, smokeTxs: txs,
    quoteId: quoteId.toString(), policyId: policyId.toString(),
    premiumBaseUnits: premium.toString(), policyStatus: Number(policy[7]) };
  writeFileSync("deployments/bsc-testnet-v2.json", JSON.stringify(record, null, 2));
  console.log("wrote deployments/bsc-testnet-v2.json");
  console.log("deployer balance left:", ethers.formatEther(await provider.getBalance(deployer.address)));
}
main().catch((e) => { console.error(e); process.exit(1); });
