import fhevmPlugin from "@fhevm/hardhat-plugin-v3";
import hardhatToolboxMochaEthers from "@nomicfoundation/hardhat-toolbox-mocha-ethers";
import { defineConfig } from "hardhat/config";

// Deployer key comes from .env (gitignored, 0600) via scripts; never hardcode.
const bscPrivateKey = process.env.BSC_TESTNET_PRIVATE_KEY;

export default defineConfig({
  plugins: [hardhatToolboxMochaEthers, fhevmPlugin],
  solidity: {
    version: "0.8.27",
    settings: {
      evmVersion: "cancun", // required by FHEVM
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    bscTestnet: {
      type: "http",
      chainId: 97,
      url: process.env.BSC_TESTNET_RPC_URL ?? "https://data-seed-prebsc-1-s1.binance.org:8545",
      accounts: bscPrivateKey ? [bscPrivateKey] : [],
    },
  },
});
