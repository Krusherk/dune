// Deploy CoverPool to BSC testnet (chain 97).
// Required env (in .env, gitignored): BSC_TESTNET_PRIVATE_KEY (fresh deployer,
// never a personal wallet), TOKEN_ADDRESS (official cUSDCMock on BSC testnet).
// Optional: ATTESTOR_ADDRESS, JUROR1..3 (default: deployer-derived demo keys
// must be supplied explicitly for a public demo — see docs/ARCHITECTURE.md).
import { network } from "hardhat";
import { writeFileSync, mkdirSync } from "node:fs";

const { ethers } = await network.connect();

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) throw new Error("No deployer: set BSC_TESTNET_PRIVATE_KEY in .env");
  const token = process.env.TOKEN_ADDRESS;
  if (!token) throw new Error("Set TOKEN_ADDRESS to the official cUSDCMock address (see docs/RESEARCH.md)");
  const attestor = process.env.ATTESTOR_ADDRESS ?? deployer.address;
  const jurors = [
    process.env.JUROR1_ADDRESS ?? deployer.address,
    process.env.JUROR2_ADDRESS,
    process.env.JUROR3_ADDRESS,
  ];
  if (!jurors[1] || !jurors[2]) {
    throw new Error("Set JUROR2_ADDRESS and JUROR3_ADDRESS (jury must be 3 distinct addresses)");
  }

  console.log("Deployer:", deployer.address);
  console.log("Token:", token);
  console.log("Attestor (mock):", attestor);
  console.log("Jurors:", jurors);

  const pool = await ethers.deployContract("CoverPool", [token, attestor, jurors]);
  await pool.waitForDeployment();
  const address = await pool.getAddress();
  const tx = pool.deploymentTransaction();
  console.log("CoverPool:", address);
  console.log("Deploy tx:", tx?.hash);

  mkdirSync("deployments", { recursive: true });
  writeFileSync(
    "deployments/bsc-testnet.json",
    JSON.stringify(
      { chainId: 97, coverPool: address, token, attestor, jurors, deployTx: tx?.hash, deployedAt: new Date().toISOString() },
      null,
      2,
    ),
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
