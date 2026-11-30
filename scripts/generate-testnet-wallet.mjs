import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ethers } from 'ethers';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const ENV_PATH = path.join(ROOT, '.env');

if (fs.existsSync(ENV_PATH)) {
  const existing = fs.readFileSync(ENV_PATH, 'utf8');
  const m = existing.match(/DEPLOYER_PRIVATE_KEY=(0x[0-9a-fA-F]{64})/);
  if (m) {
    const w = new ethers.Wallet(m[1]);
    console.log('Existing local testnet wallet found in .env (private key NOT printed):');
    console.log('PUBLIC_DEPLOYER_ADDRESS:', w.address);
    process.exit(0);
  }
}

const deployer = ethers.Wallet.createRandom();
const safeHarbor = ethers.Wallet.createRandom();

const envContent = [
  `DEPLOYER_PRIVATE_KEY=${deployer.privateKey}`,
  `SAFE_HARBOR_ADDRESS=${safeHarbor.address}`,
  `BASE_SEPOLIA_RPC=https://sepolia.base.org`,
  `REACTIVE_LASNA_RPC=https://lasna-rpc.rnk.dev/`,
  `BASE_SEPOLIA_CALLBACK_PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585`,
  `BASE_SEPOLIA_LREACT_FAUCET=0x2afaFD298b23b62760711756088F75B7409f5967`,
].join('\n') + '\n';

fs.writeFileSync(ENV_PATH, envContent, { encoding: 'utf8', mode: 0o600 });
console.log('Created fresh TESTNET-ONLY deployer wallet in .env (gitignored; private key NOT printed).');
console.log('PUBLIC_DEPLOYER_ADDRESS:', deployer.address);
console.log('PUBLIC_SAFE_HARBOR_ADDRESS:', safeHarbor.address);
console.log('Next step: Drip >= 0.05 free Base Sepolia ETH to PUBLIC_DEPLOYER_ADDRESS, then run `npm run deploy:live`.');
