import fs from 'node:fs';
import path from 'node:path';
import { ethers } from 'ethers';
import { ROOT } from './env.mjs';

const ENV_PATH = path.join(ROOT, '.env');
const SAFE_HARBOR_PLACEHOLDER = '0xYOUR_SAFE_HARBOR_WALLET';
const requestedHarbor = process.argv[2] ?? process.env.SAFE_HARBOR_ADDRESS;
const harborInput = requestedHarbor?.trim();
if (requestedHarbor !== undefined &&
    (!/^0x[0-9a-f]{40}$/i.test(harborInput) || !ethers.isAddress(harborInput) || ethers.getAddress(harborInput) === ethers.ZeroAddress)) {
  throw new Error('SAFE_HARBOR_ADDRESS must be a nonzero EVM wallet address under your control.');
}
const safeHarborAddress = harborInput ? ethers.getAddress(harborInput) : null;

if (fs.existsSync(ENV_PATH)) {
  const existing = fs.readFileSync(ENV_PATH, 'utf8');
  const m = existing.match(/DEPLOYER_PRIVATE_KEY=(0x[0-9a-fA-F]{64})/);
  if (m) {
    const w = new ethers.Wallet(m[1]);
    if (safeHarborAddress) {
      const setting = `SAFE_HARBOR_ADDRESS=${safeHarborAddress}`;
      const existingSetting = /^[ \t]*SAFE_HARBOR_ADDRESS[ \t]*=[^\r\n]*/m;
      const eol = existing.includes('\r\n') ? '\r\n' : '\n';
      const updated = existingSetting.test(existing)
        ? existing.replace(existingSetting, setting)
        : existing + (existing.endsWith('\n') ? '' : eol) + setting + eol;
      if (updated !== existing) fs.writeFileSync(ENV_PATH, updated, { encoding: 'utf8', mode: 0o600 });
      console.log('PUBLIC_SAFE_HARBOR_ADDRESS:', safeHarborAddress);
    } else {
      console.warn('Existing SAFE_HARBOR_ADDRESS kept. Set it to a wallet you control before deploying.');
    }
    console.log('Existing local testnet wallet found in .env (private key NOT printed):');
    console.log('PUBLIC_DEPLOYER_ADDRESS:', w.address);
    process.exit(0);
  }
}

const deployer = ethers.Wallet.createRandom();

const envContent = [
  `DEPLOYER_PRIVATE_KEY=${deployer.privateKey}`,
  `SAFE_HARBOR_ADDRESS=${safeHarborAddress ?? SAFE_HARBOR_PLACEHOLDER}`,
  'BASE_SEPOLIA_RPC=https://sepolia.base.org',
  'REACTIVE_LASNA_RPC=https://lasna-rpc.rnk.dev/',
  'BASE_SEPOLIA_CALLBACK_PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585',
  'BASE_SEPOLIA_LREACT_FAUCET=0x2afaFD298b23b62760711756088F75B7409f5967',
].join('\n') + '\n';

fs.writeFileSync(ENV_PATH, envContent, { encoding: 'utf8', mode: 0o600 });
console.log('Created fresh TESTNET-ONLY deployer wallet in .env (gitignored; private key NOT printed).');
console.log('PUBLIC_DEPLOYER_ADDRESS:', deployer.address);
if (safeHarborAddress) {
  console.log('PUBLIC_SAFE_HARBOR_ADDRESS:', safeHarborAddress);
} else {
  console.warn(`SAFE_HARBOR_ADDRESS=${SAFE_HARBOR_PLACEHOLDER}. Replace this placeholder with a wallet you control before deploying.`);
}
console.log('Next step: Drip >= 0.05 free Base Sepolia ETH to PUBLIC_DEPLOYER_ADDRESS, then run `npm run deploy:live`.');
