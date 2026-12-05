import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '../..');
export const PROOF_PATH = path.join(ROOT, 'deployments', 'live-proof.json');
export const OMNI_SYSTEM = '0x8888888888888888888888888888888888888888';
export const DEFAULT_COOLDOWN_SECONDS = 5;

export function loadEnv() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.+)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].trim();
    }
  }
}

export function requirePrivateKey() {
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  if (!/^(?:0x)?[0-9a-f]{64}$/i.test(pk ?? '')) {
    throw new Error('Set a valid DEPLOYER_PRIVATE_KEY in .env (run `npm run wallet:new` first).');
  }
  return pk;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function readProof() {
  if (!fs.existsSync(PROOF_PATH)) return {};
  return JSON.parse(fs.readFileSync(PROOF_PATH, 'utf8'));
}

export function mergeAndWriteProof(patch) {
  const existing = readProof();
  const mergedCooldown = patch.cooldownHardening
    ? {
        ...(existing.cooldownHardening || {}),
        ...patch.cooldownHardening,
        transactions: {
          ...(existing.cooldownHardening?.transactions || {}),
          ...(patch.cooldownHardening.transactions || {}),
        },
      }
    : existing.cooldownHardening;

  const next = {
    ...existing,
    ...patch,
    ...(mergedCooldown ? { cooldownHardening: mergedCooldown } : {}),
  };

  fs.mkdirSync(path.dirname(PROOF_PATH), { recursive: true });
  fs.writeFileSync(PROOF_PATH, JSON.stringify(next, null, 2) + '\n', 'utf8');
  return next;
}

export async function hardenShieldCooldown(
  shieldContract,
  shieldAddress,
  chainId,
  cooldownSeconds = DEFAULT_COOLDOWN_SECONDS,
  txOpts = {}
) {
  const tx = await shieldContract.setCooldownSeconds(cooldownSeconds, txOpts);
  const receipt = await tx.wait();
  return {
    chainId,
    shield: shieldAddress,
    txHash: receipt.hash,
    blockNumber: receipt.blockNumber,
  };
}
