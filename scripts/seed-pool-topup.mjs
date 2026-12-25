// Seed pool bigger + top up relayer gas + fresh solvency proof.
// Testnet mock money only. Keys from .env, never printed.
import { ethers } from "ethers";
import { readFileSync, writeFileSync } from "node:fs";
import { createFhevmClient, initFhevmRuntime, setFhevmRuntimeConfig } from "@fhevm/sdk/ethers";
import { bscTestnet, sepolia } from "@fhevm/sdk/chains";

for (const line of readFileSync(".env", "utf8").split("\n")) {
  const m = line.match(/^([A-Z_0-9]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}
const U = 1_000_000n;
const POOL = "0x505c12C3140202C8B9362a22C7D19eDF604aa05c";
const TOKEN = "0xbD875FBC6048461f703691793049Da082CeF9e78";
const UNDERLYING = "0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC";
const SEED = 20_000n * U; // covers max 5,000 policy x4; liabilities currently 100
const RPCS = ["https://bsc-testnet-dataseed.bnbchain.org",
  "https://data-seed-prebsc-1-s1.bnbchain.org:8545",
  "https://bsc-testnet-rpc.publicnode.com"];

let provider;
for (const rpc of RPCS) {
  try { provider = new ethers.JsonRpcProvider(rpc, 97); await provider.getBlockNumber(); console.log("RPC", rpc); break; }
  catch { console.log("RPC down", rpc); provider = null; }
}
if (!provider) throw new Error("all RPCs down");

const deployer = new ethers.Wallet(process.env.BSC_TESTNET_PRIVATE_KEY, provider);
const relayer = new ethers.Wallet(process.env.ATTESTOR_PRIVATE_KEY, provider);
const bal = async (w) => ethers.formatEther(await provider.getBalance(w.address));
console.log("before deployer", deployer.address, await bal(deployer));
console.log("before relayer", relayer.address, await bal(relayer));

const txs = {};
async function send(label, p) {
  const tx = await p; const r = await tx.wait();
  if (r.status !== 1) throw new Error(label + " reverted");
  txs[label] = tx.hash; console.log(label, tx.hash, "gas", r.gasUsed.toString());
}

// 1) top relayer to ~0.03 tBNB
if ((await provider.getBalance(relayer.address)) < ethers.parseEther("0.03"))
  await send("topUpRelayer", deployer.sendTransaction({ to: relayer.address, value: ethers.parseEther("0.02") }));

// 2) seed pool 20,000 test cUSD (mint free underlying -> approve -> wrap to pool)
const under = new ethers.Contract(UNDERLYING, [
  "function mint(address,uint256)", "function approve(address,uint256) returns (bool)",
  "function allowance(address,address) view returns (uint256)"], relayer);
const token = new ethers.Contract(TOKEN, ["function wrap(address,uint256) returns (bytes32)"], relayer);
await send("mintSeed", under.mint(relayer.address, SEED));
if ((await under.allowance(relayer.address, TOKEN)) < SEED)
  await send("approveSeed", under.approve(TOKEN, SEED * 2n));
await send("seedPool20000", token.wrap(POOL, SEED));

// 3) fresh solvency proof: request -> public decrypt -> finalize
const artifact = JSON.parse(readFileSync("artifacts/contracts/CoverPool.sol/CoverPool.json", "utf8"));
const pool = new ethers.Contract(POOL, artifact.abi, relayer);
await send("requestSolvency", pool.requestSolvencyCheck());
const handle = await pool.pendingSolvencyHandle();
console.log("solvency handle", handle);
setFhevmRuntimeConfig({});
await initFhevmRuntime();
const sepoliaProvider = new ethers.JsonRpcProvider("https://ethereum-sepolia-rpc.publicnode.com", 11155111);
const fhevm = createFhevmClient({ provider, chain: bscTestnet,
  options: { keyVerification: { chain: sepolia, client: sepoliaProvider } } });
const dec = await fhevm.decryptPublicValuesWithSignatures({ encryptedValues: [handle] });
console.log("solvent cleartext:", String(dec.clearValues[0].value));
await send("finalizeSolvency", pool.finalizeSolvency(
  dec.checkSignaturesArgs.handlesList,
  dec.checkSignaturesArgs.abiEncodedCleartexts,
  dec.checkSignaturesArgs.decryptionProof));

console.log("after deployer", await bal(deployer));
console.log("after relayer", await bal(relayer));
console.log("solvencyKnown", await pool.solvencyKnown(), "lastSolvent", await pool.lastSolvent(),
  "at", String(await pool.lastSolvencyAt()));
writeFileSync("deployments/pool-topup-2026-12-25.json", JSON.stringify({
  at: new Date().toISOString(), pool: POOL, seedCusd: "20000",
  relayer: relayer.address, txs,
  deployerTbnbAfter: await bal(deployer), relayerTbnbAfter: await bal(relayer),
  lastSolvent: await pool.lastSolvent(), lastSolvencyAt: String(await pool.lastSolvencyAt()),
}, null, 2));
console.log("wrote deployments/pool-topup-2026-12-25.json");
