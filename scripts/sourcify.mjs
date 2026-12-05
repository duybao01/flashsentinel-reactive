import fs from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';

const API = 'https://sourcify.dev/server/v2';
const HEADERS = {
  Accept: 'application/json',
  'User-Agent': 'FlashSentinel/1.0 (+https://github.com/duybao01/flashsentinel-reactive)',
};

function sourceInput() {
  const sources = {};
  for (const file of fs.readdirSync(new URL('../contracts/', import.meta.url))) {
    if (!file.endsWith('.sol')) continue;
    const sourcePath = 'contracts/' + file;
    sources[sourcePath] = { content: fs.readFileSync(new URL('../' + sourcePath, import.meta.url), 'utf8') };
  }
  const vendor = new URL('../lib/reactive-lib-omni/', import.meta.url);
  function collectVendor(dir) {
    for (const entry of fs.readdirSync(new URL(dir + '/', vendor), { withFileTypes: true })) {
      const sourcePath = dir + '/' + entry.name;
      if (entry.isDirectory()) collectVendor(sourcePath);
      else if (entry.name.endsWith('.sol')) {
        sources['@reactive/' + sourcePath] = { content: fs.readFileSync(new URL(sourcePath, vendor), 'utf8') };
      }
    }
  }
  collectVendor('src');
  return {
    language: 'Solidity',
    sources,
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun' },
  };
}

function requireExactMatch(chainId, address, contract) {
  const label = 'Sourcify ' + chainId + '/' + address;
  if (contract?.chainId !== String(chainId) || contract.address?.toLowerCase() !== address.toLowerCase()) {
    throw new Error(label + ' returned a different contract');
  }
  const { match, creationMatch, runtimeMatch } = contract;
  if (match !== 'exact_match' || creationMatch !== 'exact_match' || runtimeMatch !== 'exact_match') {
    throw new Error(label + ' match=' + match + ', creationMatch=' + creationMatch + ', runtimeMatch=' + runtimeMatch);
  }
}

export async function requireSourcifyExactMatch(chainId, address, contractIdentifier) {
  const contractUrl = API + '/contract/' + chainId + '/' + address + '?fields=compilation';
  const response = await fetch(contractUrl, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
  if (response.status !== 200) {
    throw new Error('Sourcify contract lookup ' + chainId + '/' + address + ' HTTP ' + response.status);
  }
  const contract = await response.json();
  requireExactMatch(chainId, address, contract);
  if (contract.compilation?.fullyQualifiedName !== contractIdentifier) {
    throw new Error('Sourcify ' + chainId + '/' + address + ' is not ' + contractIdentifier);
  }
  console.log('[SOURCIFY ' + chainId + '] ' + address + ' creation/runtime exact_match');
  return true;
}

export async function verifySourcifyV2(chainId, address, contractPath, contractName, creationTransactionHash) {
  const label = 'Sourcify ' + chainId + '/' + address;
  const contractIdentifier = contractPath + ':' + contractName;
  const response = await fetch(API + '/verify/' + chainId + '/' + address, {
    method: 'POST',
    headers: { ...HEADERS, 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({
      stdJsonInput: sourceInput(),
      compilerVersion: '0.8.29+commit.ab55807c',
      contractIdentifier,
      creationTransactionHash,
    }),
  });
  if (response.status === 409) return requireSourcifyExactMatch(chainId, address, contractIdentifier);
  if (response.status !== 202) throw new Error(label + ' verification submission HTTP ' + response.status);

  const { verificationId } = await response.json();
  if (typeof verificationId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(verificationId)) {
    throw new Error(label + ' returned an invalid verificationId');
  }

  for (let attempt = 0; attempt < 15; attempt += 1) {
    if (attempt > 0) await delay(4000);
    const status = await fetch(API + '/verify/' + verificationId, {
      headers: HEADERS,
      signal: AbortSignal.timeout(12000),
    });
    if (status.status !== 200) throw new Error(label + ' job ' + verificationId + ' HTTP ' + status.status);
    const job = await status.json();
    if (job.verificationId !== verificationId || typeof job.isJobCompleted !== 'boolean') {
      throw new Error(label + ' returned an invalid job response for ' + verificationId);
    }
    if (!job.isJobCompleted) continue;
    if (job.error) {
      throw new Error(label + ' job ' + verificationId + ' failed: ' + job.error.customCode + ' ' + job.error.message);
    }
    requireExactMatch(chainId, address, job.contract);
    console.log('[SOURCIFY ' + chainId + '] ' + address + ' creation/runtime exact_match (job ' + verificationId + ')');
    return true;
  }
  throw new Error(label + ' job ' + verificationId + ' is still pending after 15 polls');
}
