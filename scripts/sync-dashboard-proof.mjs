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
  ...(proof.cooldownHardening && { cooldownHardening: proof.cooldownHardening }),
};

const src = fs.readFileSync(workerSrcPath, 'utf8');
const liveProofBlock = /const LIVE_PROOF(?::\s*[^=]+)?\s*=\s*\{[\s\S]*?\n\};/;
if (!liveProofBlock.test(src)) {
  throw new Error('Could not find LIVE_PROOF block in dashboard-worker/src/index.ts');
}
const updated = src.replace(liveProofBlock, (previous) => {
  const newline = previous.includes('\r\n') ? '\r\n' : '\n';
  return `const LIVE_PROOF: any = ${JSON.stringify(embedded, null, 2).replaceAll('\n', newline)};`;
});
if (updated === src) {
  console.log('Worker proof is already in sync with deployments/live-proof.json.');
} else {
  fs.writeFileSync(workerSrcPath, updated, 'utf8');
  console.log('Synced deployments/live-proof.json into dashboard-worker/src/index.ts.');
}
