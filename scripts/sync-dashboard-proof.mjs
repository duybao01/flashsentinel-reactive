import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const proofPath = path.join(ROOT, 'deployments', 'live-proof.json');
const workerSrcPath = path.join(ROOT, 'dashboard-worker', 'src', 'index.ts');

if (!fs.existsSync(proofPath)) {
  throw new Error('Missing deployments/live-proof.json. Run `npm run deploy:live` first.');
}

const proof = JSON.parse(fs.readFileSync(proofPath, 'utf8'));
const embedded = {
  deployed: true,
  deployedAt: proof.deployedAt,
  deployer: proof.deployer,
  safeHarbor: proof.safeHarbor,
  contracts: proof.contracts,
  scenarios: proof.scenarios,
  crossChainProof: proof.crossChainProof || null,
  dynamicSubscribeProof: proof.dynamicSubscribeProof || null,
};

const src = fs.readFileSync(workerSrcPath, 'utf8');
const updated = src.replace(
  /const LIVE_PROOF(?::\s*[\s\S]*?)?\s*=\s*\{[\s\S]*?\n\};/,
  `const LIVE_PROOF: any = ${JSON.stringify(embedded, null, 2)};`
);
if (updated === src) {
  throw new Error('Could not find LIVE_PROOF block in dashboard-worker/src/index.ts');
}
fs.writeFileSync(workerSrcPath, updated, 'utf8');
console.log('Synced deployments/live-proof.json (including crossChainProof) into dashboard-worker/src/index.ts!');
