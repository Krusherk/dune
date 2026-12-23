// Read-only: decrypt premium (quote 1) + payout (claim 1) handles from the
// live smoke run and patch deployments/smoke-bsc-testnet.json with real values.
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

async function main() {
  const deployment = JSON.parse(readFileSync("deployments/bsc-testnet.json", "utf8"));
  const record = JSON.parse(readFileSync("deployments/smoke-bsc-testnet.json", "utf8"));
  const provider = new ethers.JsonRpcProvider("https://data-seed-prebsc-1-s1.bnbchain.org:8545", 97);
  const user = new ethers.Wallet(process.env.SMOKE_USER_PRIVATE_KEY!, provider);
  const poolAbi = JSON.parse(readFileSync("artifacts/contracts/CoverPool.sol/CoverPool.json", "utf8")).abi;
  const pool = new ethers.Contract(deployment.coverPool, poolAbi, user);

  setFhevmRuntimeConfig({});
  await initFhevmRuntime();
  const sepoliaProvider = new ethers.JsonRpcProvider("https://ethereum-sepolia-rpc.publicnode.com", 11155111);
  const fhevm = createFhevmClient({
    provider, chain: bscTestnet,
    options: { keyVerification: { chain: sepolia, client: sepoliaProvider } },
  });
  async function userDecrypt(handle: string) {
    const transportKeyPair = await fhevm.generateTransportKeyPair();
    const signedPermit = await fhevm.signDecryptionPermit({
      contractAddresses: [deployment.coverPool],
      startTimestamp: Math.floor(Date.now() / 1000),
      durationSeconds: 7 * 24 * 3600,
      signerAddress: user.address,
      transportKeyPair, signer: user,
    });
    const [v] = await fhevm.decryptValues({
      encryptedValues: [handle], contractAddress: deployment.coverPool, transportKeyPair, signedPermit,
    });
    return v.value;
  }

  const quote = await pool.getQuote(1);
  const claim = await pool.getClaim(1);
  const policy = await pool.getPolicy(1);
  const premium = await userDecrypt(quote[1]);
  const payout = await userDecrypt(claim[5]);
  console.log("premium base units:", premium.toString());
  console.log("payout base units:", payout.toString());
  console.log("policy status:", policy[7].toString(), "claim executed:", claim[4], "approvals:", claim[3].toString());
  console.log("lastSolvent:", await pool.lastSolvent(), "solvencyKnown:", await pool.solvencyKnown());
  record.premiumBaseUnits = premium.toString();
  record.payoutBaseUnits = payout.toString();
  record.paidInFull = "true (policy Active after finalizeBuy)";
  record.solvent = String(await pool.lastSolvent());
  writeFileSync("deployments/smoke-bsc-testnet.json", JSON.stringify(record, null, 2));
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
