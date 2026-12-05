import { encodeEnrollVaultCalldata, isStorageWord, parseRadarTarget, rpcBatch, slotToAddress } from './logic.mts';

export interface Env {
  BASE_MAINNET_RPC?: string;
}

const BASE_SEPOLIA_RPCS = [
  'https://base-sepolia-rpc.publicnode.com',
  'https://base-sepolia.drpc.org',
  'https://sepolia.base.org',
];
const BASE_MAINNET_RPCS = [
  'https://base-rpc.publicnode.com',
  'https://mainnet.base.org',
  'https://base.gateway.tenderly.co',
];
const BASE_RADAR_RPCS = [
  ...BASE_MAINNET_RPCS,
  'https://base-mainnet.public.blastapi.io',
  'https://rpc.nodeflare.app/base/public',
  'https://base-pokt.nodies.app',
  'https://base.rpc.thirdweb.com',
  'https://base.api.pocket.network',
];
const RADAR_CACHE_SECONDS = 60;
const RADAR_RPC_TIMEOUT_MS = 1400;
const RADAR_SCAN_TIMEOUT_MS = 3800;
const ETH_SEPOLIA_RPCS = [
  'https://sepolia.gateway.tenderly.co',
  'https://ethereum-sepolia.publicnode.com',
  'https://ethereum-sepolia-rpc.publicnode.com',
];
const UNICHAIN_SEPOLIA_RPC = 'https://sepolia.unichain.org';
const UNICHAIN_MAINNET_RPC = 'https://mainnet.unichain.org';
const ETH_MAINNET_RPC = 'https://ethereum-rpc.publicnode.com';
const LASNA_RPC = 'https://lasna-rpc.rnk.dev/';

const EIP1967_IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const EIP1967_ADMIN_SLOT = '0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103';
const EIP1967_BEACON_SLOT = '0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50';
const OZ_LEGACY_IMPL_SLOT = '0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3';
const OZ_LEGACY_ADMIN_SLOT = '0x10d6a54a4754c8869d6886b5f5d7fbfa5b4522237ea5c60d11bc4e7a1ff9390b';

const SEL_EVALUATED_LOGS = '0xc967b3a9';
const SEL_CALLBACKS_REQ = '0x2a7c969c';
const SEL_BENIGN_IGNORED = '0x63f62f14';
const SEL_INCIDENT_COUNT = '0x95962692';
const SEL_ENROLLED_COUNT = '0x2ac16cad';
const SEL_VAULT_FROZEN = '0x054f7d9c';
const SEL_GET_INCIDENT = '0x9578615e';

// Auto-updated by `scripts/sync-dashboard-proof.mjs`
const LIVE_PROOF: any = {
  "deployed": true,
  "deployedAt": "2026-12-05T14:19:33.858Z",
  "deployer": "0xB1ba1c7dF214146AC93921431937cdEAa1135e07",
  "safeHarbor": "0x3659DaF21efDa423dE3C0B8565fD9FC452b4fA70",
  "contracts": {
    "MonitoredDeFiVault": "0x5fb5e8a9F5e6C2FC78c35BE216320058E786D4b2",
    "FlashSentinelRegistry": "0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994",
    "FlashSentinelShield": "0xA2A28243a9aeD0439144F07755F924F61e1bCC2F",
    "FlashSentinelReactive": "0x73551143E8eff0f21c569716E5C43Eb7D2a5B397"
  },
  "scenarios": [
    {
      "id": "benign-allowlisted-upgrade",
      "label": "Allowlisted Upgrade",
      "originTxHash": "0xfddaff6683d1484117206d103d11508cfd847e7537a384c7bb90f61826137bcf",
      "reactiveTxHash": "0xdc1c9c7fe4af46c1ea611bdd6bacb34bd47747b382148eab70382a0842e69a5b",
      "callbackExpected": false,
      "vaultRemainedActive": true
    },
    {
      "id": "malicious-proxy-upgrade",
      "label": "Malicious EIP-1967 Proxy Upgrade -> Auto-Freeze & Evacuate",
      "originTxHash": "0x672f66a726b78ba9c55876c0ac4d954e78448ce1ef60f3dab1d29c384a135ce4",
      "originBlockNumber": 67792416,
      "reactiveTxHash": "0xbdddc717b94656b73533071f74e10940d496990d35ef1c6db1d68c0bad6e22f8",
      "callbackTxHash": "0xa3511abaa0112c4e295689b2435e7194f71d9e75684c91f97e586b4cee993e00",
      "wallClockLatencyMs": 1678,
      "incidentId": "0x21224076e8142236b373000394ae102813e5308407e4dbb6985f874a6ffbee26",
      "threatType": 1,
      "threatScore": 100,
      "originTimestamp": 1796480352,
      "reactiveTimestamp": 1796480351,
      "callbackTimestamp": 1796480353,
      "endToEndSeconds": 1,
      "evacuatedWei": "500000000000000",
      "callbackBlockNumber": 67792423,
      "baseSepoliaBlockDelta": 7
    },
    {
      "id": "rogue-admin-takeover",
      "label": "Unauthorized EIP-1967 ProxyAdmin Change -> Auto-Freeze & Evacuate",
      "originTxHash": "0x6f53d31027b2c255848b06c4f6be6b295d6fd0c1a897c9a3fd37f6588a43ce78",
      "originBlockNumber": 67792469,
      "reactiveTxHash": "0x3b8a5b3d798bfe7f7b06b0c0a2552afd2b06d199c782c409ee1dbd846d0ec10b",
      "callbackTxHash": "0x284ba6bf1544c1e6b022ee5a0d37d0818805b7389519c1599db8a0c803a3f743",
      "wallClockLatencyMs": 1636,
      "incidentId": "0xd758ed6f1d857a8f6e2d92b13ff39405112b96035456b3d3d88c1d8a1a409e6e",
      "threatType": 2,
      "threatScore": 95,
      "originTimestamp": 1796480362,
      "reactiveTimestamp": 1796480362,
      "callbackTimestamp": 1796480364,
      "endToEndSeconds": 2,
      "evacuatedWei": "300000000000000",
      "callbackBlockNumber": 67792477,
      "baseSepoliaBlockDelta": 8
    },
    {
      "id": "rapid-liquidity-drain",
      "label": "Rapid 45% TVL Liquidity Drain -> Auto-Freeze & Evacuate",
      "originTxHash": "0xeda5a6aff150b9547a7161459841d0bcea7fd4fdc7dc4498ecc622f6a6fc2532",
      "originBlockNumber": 67792517,
      "reactiveTxHash": "0x55d00be899bbe8b6b08445fa3675227311db8a9ef71f9722ebf2055197a545a3",
      "callbackTxHash": "0x304f464aff10c4c1005368bb0b86f743f733f33dbbd3af3a638500dc18d2b68f",
      "wallClockLatencyMs": 1614,
      "incidentId": "0x4fdc8d6b76fff10d92b1e09ff09b6ad9d20f6fa52d101f12277be7ba35ed6f6f",
      "threatType": 3,
      "threatScore": 88,
      "originTimestamp": 1796480372,
      "reactiveTimestamp": 1796480372,
      "callbackTimestamp": 1796480373,
      "endToEndSeconds": 1,
      "evacuatedWei": "300000000000000",
      "callbackBlockNumber": 67792524,
      "baseSepoliaBlockDelta": 7
    }
  ],
  "crossChainProof": {
    "deployedAt": "2026-12-05T14:21:39.724Z",
    "route": "Base Sepolia (84532) -> Reactive Lasna Omni (5318007) -> Ethereum Sepolia (11155111)",
    "originChainId": 84532,
    "destinationChainId": 11155111,
    "ethSepoliaCallbackProxy": "0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4",
    "contracts": {
      "BaseOriginVault": "0x5fb5e8a9F5e6C2FC78c35BE216320058E786D4b2",
      "LasnaCrossChainReactive": "0xCF42a4A324868B04b08CD31E0BEF0C47C527DaF6",
      "EthSepoliaRegistry": "0xdEcad357135aD202cAa3d6c2300423e0b2ABd9c3",
      "EthSepoliaTreasuryVault": "0x62D030c2Df631ed1e677d05e2D4Ed67f9f070281",
      "EthSepoliaShield": "0x3eCC00cFc2affd17932daf42fBf48378372d2339"
    },
    "sourcifyVerified": {
      "vault": true,
      "registry": true,
      "shield": true
    },
    "execution": {
      "id": "cross-chain-base-to-sepolia",
      "label": "TRUE Cross-Chain: Base Sepolia (84532) Proxy Exploit -> Eth Sepolia (11155111) L1 Treasury Evacuation",
      "originChain": "Base Sepolia (84532)",
      "destinationChain": "Ethereum Sepolia (11155111)",
      "originTxHash": "0x359ab66eead2168e40c140176f1ae4f39f19d510670aadc3592663c1453588f3",
      "originBlockNumber": 67793086,
      "reactiveTxHash": "0x3321189cc9f8b1989ac6217aebdb36c29a3212f96319823b8389f29910eb99e5",
      "reactiveBlockNumber": 10019068,
      "callbackTxHash": "0xffa2a0be46e695e38817740265d2ff1f040b6be2bd52f76996a699453b6a3af7",
      "callbackBlockNumber": 12276427,
      "wallClockLatencyMs": 12107,
      "incidentId": "0x927ef284791de52af352890fc1d16a6f4ff604841f70fd3cd8cbfa42483047d1",
      "threatType": 1,
      "threatScore": 100,
      "originTimestamp": 1796480486,
      "reactiveTimestamp": 1796480485,
      "callbackTimestamp": 1796480496,
      "endToEndSeconds": 10,
      "evacuatedWei": "500000000000000",
      "ethVaultFrozen": true,
      "safeHarborSepoliaWei": "1600000000000000"
    }
  },
  "dynamicSubscribeProof": {
    "provedAt": "2026-12-05T14:23:28.186Z",
    "description": "Zero-Admin Self-Expanding Protocol: Vault #2 deployed AFTER Reactive contract -> enrolled via Registry -> Lasna dynamically called SYSTEM.subscribe() inside react() -> Vault #2 attacked & autonomously evacuated!",
    "chainId": 11155111,
    "contracts": {
      "LasnaDynamicReactive": "0xBF960B0e1600d5580224bcd808A1b28444D43C02",
      "EthSepoliaDynamicShield": "0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994",
      "EthSepoliaVault2": "0x4639D3D1ACec392d08D779C0cD24bBd0242CA433"
    },
    "transactions": {
      "enrollVault2TxHash": "0x64d3e3a1793b6eed17b41344335e4c23da7f79134f4f2267b715e1e904f30911",
      "enrollVault2Block": 12276433,
      "lasnaDynamicSubscribeTxHash": "0x8f1c12f6543bcbbd21c50ca80337b4ed57205f0c21c873bf5029ff74aae9f492",
      "lasnaDynamicSubscribeBlock": 10019157,
      "vault2AttackTxHash": "0x138f6308557ac0ad6e574900499acc75ee4893980098c8ade77566a5d8e333b9",
      "vault2AttackBlock": 12276434,
      "lasnaThreatDetectedTxHash": "0x0517edfb60d02907586121b4f6dfaaac2d7a48e2e4e80e23ab5df49091b0c913",
      "ethSepoliaEvacuationCallbackTxHash": "0x4fea70d242cdf5f8764200c560dd7bbdf320395e2a9170af1c838739c811a2a5",
      "wallClockLatencyMs": 11606,
      "evacuatedWei": "300000000000000",
      "vault2Frozen": true,
      "ethSepoliaEvacuationCallbackBlock": 12276435,
      "originTimestamp": 1796480592,
      "callbackTimestamp": 1796480604,
      "lasnaSystemSubscribeCount": 3,
      "lasnaEnrollmentAdminTxCount": 0
    }
  },
  "cooldownHardening": {
    "cooldownSeconds": 5,
    "transactions": {
      "baseShield": {
        "chainId": 84532,
        "shield": "0xA2A28243a9aeD0439144F07755F924F61e1bCC2F",
        "txHash": "0x2d67d0b7fb0902460389e1d08ef3031950bcd896b051a3d3b6d1af98bc1fc480",
        "blockNumber": 67811359
      },
      "ethereumShield": {
        "chainId": 11155111,
        "shield": "0x3eCC00cFc2affd17932daf42fBf48378372d2339",
        "txHash": "0x949968f45f6c96768c63a4f65ae76a12ea16fc360604164781f8f3a4eb4d7e1f",
        "blockNumber": 12276688
      },
      "ethereumDynamicShield": {
        "chainId": 11155111,
        "shield": "0x6913904a94A9D35e1B2835b4a87Fe2767E2Ae994",
        "txHash": "0x05eb7770214d2ea0ef8f6044d4455c4f6aa90d377e8d95a8af1f60fbb19be7f3",
        "blockNumber": 12276689
      }
    }
  }
};

async function rpcCall(urlOrList: string | string[], method: string, params: unknown[] = []): Promise<any> {
  const urls = Array.isArray(urlOrList) ? urlOrList : [urlOrList];
  let lastErr: any = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
      const data: any = await res.json();
      if (data.error) throw new Error(data.error.message || 'RPC error');
      return data.result;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('All RPC endpoints failed');
}

function hexToDec(hex: unknown): number | null {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x')) return null;
  const value = Number(hex);
  return /^0x[0-9a-f]+$/i.test(hex) && Number.isSafeInteger(value) ? value : null;
}

function hexToWeiString(hex: unknown): string | null {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x')) return null;
  try { return BigInt(hex).toString(); } catch { return null; }
}

function chainRpc(chain: string): { rpc: string | string[]; chainId: number; label: string; blockTimeMs: number } {
  switch (chain) {
    case 'base-sepolia': return { rpc: BASE_SEPOLIA_RPCS, chainId: 84532, label: 'Base Sepolia', blockTimeMs: 200 };
    case 'eth-sepolia': return { rpc: ETH_SEPOLIA_RPCS, chainId: 11155111, label: 'Ethereum Sepolia', blockTimeMs: 12000 };
    case 'unichain-sepolia': return { rpc: UNICHAIN_SEPOLIA_RPC, chainId: 1301, label: 'Unichain Sepolia', blockTimeMs: 1000 };
    case 'unichain': return { rpc: UNICHAIN_MAINNET_RPC, chainId: 130, label: 'Unichain Mainnet', blockTimeMs: 1000 };
    case 'ethereum': return { rpc: ETH_MAINNET_RPC, chainId: 1, label: 'Ethereum Mainnet', blockTimeMs: 12000 };
    default: return { rpc: BASE_MAINNET_RPCS, chainId: 8453, label: 'Base Mainnet', blockTimeMs: 200 };
  }
}

const ENROLLMENT_NETWORKS = {
  'base-sepolia': {
    chainId: '0x14a34',
    label: 'Base Sepolia',
    registry: LIVE_PROOF.contracts.FlashSentinelRegistry,
    explorer: 'https://sepolia.basescan.org/tx/',
  },
  'eth-sepolia': {
    chainId: '0xaa36a7',
    label: 'Ethereum Sepolia',
    registry: LIVE_PROOF.crossChainProof.contracts.EthSepoliaRegistry,
    explorer: 'https://sepolia.etherscan.io/tx/',
  },
} as const;

function enrollmentNetwork(chain: string) {
  return Object.hasOwn(ENROLLMENT_NETWORKS, chain)
    ? ENROLLMENT_NETWORKS[chain as keyof typeof ENROLLMENT_NETWORKS]
    : null;
}

async function inspectProxy(chain: string, address: string) {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return { error: 'Invalid EVM address format (expected 0x + 40 hex chars)' };
  }
  const meta = chainRpc(chain);
  const [code, impl1967, admin1967, beacon1967, implOz, adminOz] = await rpcBatch(meta.rpc, [
    { method: 'eth_getCode', params: [address, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, EIP1967_IMPL_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, EIP1967_ADMIN_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, EIP1967_BEACON_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, OZ_LEGACY_IMPL_SLOT, 'latest'] },
    { method: 'eth_getStorageAt', params: [address, OZ_LEGACY_ADMIN_SLOT, 'latest'] },
  ]);

  if (typeof code !== 'string' || !/^0x(?:[0-9a-f]{2})*$/i.test(code) ||
      ![impl1967, admin1967, beacon1967, implOz, adminOz].every(isStorageWord)) {
    throw new Error('Incomplete RPC response for proxy inspection');
  }

  const isContract = code !== '0x';
  const implementation = slotToAddress(impl1967) || slotToAddress(implOz);
  const beacon = slotToAddress(beacon1967);
  const proxyAdmin = slotToAddress(admin1967) || slotToAddress(adminOz);
  const proxyStandard = slotToAddress(impl1967)
    ? 'EIP-1967 Transparent/UUPS Proxy'
    : beacon
      ? 'EIP-1967 Beacon Proxy'
      : slotToAddress(implOz)
        ? 'OpenZeppelin Legacy Proxy'
        : 'Non-Proxy / Direct Contract';

  let adminType = 'None';
  if (proxyAdmin) {
    const adminCode = await rpcCall(meta.rpc, 'eth_getCode', [proxyAdmin, 'latest']);
    if (!/^0x(?:[0-9a-f]{2})*$/i.test(adminCode)) throw new Error('Invalid RPC response for proxy admin code');
    adminType = adminCode !== '0x'
      ? 'Smart Contract (ProxyAdmin / Multisig)'
      : 'EOA (Single Key — Critical Risk)';
  }

  const upgradeable = Boolean(implementation || beacon);
  const riskScore = !isContract ? 0 : upgradeable && adminType.startsWith('EOA') ? 95 : upgradeable ? 72 : 18;
  const allowlistedImpl = implementation || '0x0000000000000000000000000000000000000000';
  const recommendedMaxDrainBps = upgradeable ? 2000 : 2500;
  const enrollment = isContract ? enrollmentNetwork(chain) : null;

  return {
    chain: meta.label,
    chainId: meta.chainId,
    blockTimeMs: meta.blockTimeMs,
    address,
    isContract,
    bytecodeBytes: isContract ? (code.length - 2) / 2 : 0,
    upgradeable,
    proxyStandard,
    implementation,
    beacon,
    proxyAdmin,
    adminType,
    takeoverRiskScore: riskScore,
    recommendedPolicy: {
      registryAddress: enrollment?.registry ?? null,
      safeHarbor: enrollment ? LIVE_PROOF.safeHarbor : null,
      allowlistedImpl,
      maxDrainBps: recommendedMaxDrainBps,
      enrollVaultCalldata: enrollment
        ? encodeEnrollVaultCalldata(address, LIVE_PROOF.safeHarbor, allowlistedImpl, recommendedMaxDrainBps)
        : null,
    },
    recommendedAction: isContract
      ? enrollment
        ? `Enroll a compatible vault on ${enrollment.label} to monitor its events via Reactive Lasna Omni.`
        : 'Read-only policy preview. Live enrollment is available on Base Sepolia and Ethereum Sepolia.'
      : 'No contract bytecode found at this address.',
  };
}

const BASE_MAINNET_DEFI_TARGETS = [
  { name: 'Circle USDC', category: 'Stablecoin', address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' },
  { name: 'Coinbase cbBTC', category: 'BTC Bridge', address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf' },
  { name: 'Aave v3 Pool', category: 'Lending', address: '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5' },
  { name: 'Compound v3 cUSDCv3', category: 'Lending', address: '0xb125E6687d4313864e53df431d5425969c15Eb2F' },
  { name: 'Coinbase cbETH', category: 'LST', address: '0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22' },
  { name: 'Lido wstETH', category: 'LST', address: '0xc1CBa3fCea344f92D9239c08C0568f6F2F0ee452' },
  { name: 'Moonwell Comptroller', category: 'Lending', address: '0xfBb21d0380beE3312B33c4353c8936a0F13EF26C' },
  { name: 'Morpho Blue', category: 'Immutable Credit', address: '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb' },
];

async function scanBaseMainnetRadar(configuredRpc?: string) {
  const slots = [EIP1967_IMPL_SLOT, EIP1967_ADMIN_SLOT, OZ_LEGACY_IMPL_SLOT, OZ_LEGACY_ADMIN_SLOT];
  const preferredRpc = configuredRpc?.trim();
  const publicRpcs = BASE_RADAR_RPCS.filter((rpc) => rpc !== preferredRpc);
  const offset = Math.floor(Math.random() * publicRpcs.length);
  const deadline = Date.now() + RADAR_SCAN_TIMEOUT_MS;
  const rateLimited = new Set<string>();
  // Reserve two of the Workers Free plan's 50 subrequests for the cache.
  let rpcRequestsRemaining = 48;

  const protocols = await Promise.all(BASE_MAINNET_DEFI_TARGETS.map(async (target, index) => {
    const calls = [
      { method: 'eth_getCode', params: [target.address, 'latest'] },
      ...slots.map((slot) => ({ method: 'eth_getStorageAt', params: [target.address, slot, 'latest'] })),
    ];
    const firstRpc = (offset + index) % publicRpcs.length;
    const rpcs = [...publicRpcs.slice(firstRpc), ...publicRpcs.slice(0, firstRpc)];
    if (preferredRpc) rpcs.unshift(preferredRpc);

    let rpcError = 'Radar RPC deadline exceeded';
    for (const rpc of rpcs) {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0 || rpcRequestsRemaining === 0) break;
      if (rateLimited.has(rpc)) continue;
      try {
        rpcRequestsRemaining -= 1;
        const results = await rpcBatch(rpc, calls, Math.min(RADAR_RPC_TIMEOUT_MS, remainingMs));
        return parseRadarTarget(target, results);
      } catch (error) {
        const message = error instanceof Error ? error.message : 'RPC batch failed';
        if (message === 'RPC batch HTTP 429') rateLimited.add(rpc);
        rpcError = rpc === preferredRpc ? 'Configured Base RPC failed' : message;
      }
    }

    return {
      ...target,
      bytecodeBytes: null,
      upgradeable: null,
      proxyStandard: 'Unverified',
      implementation: null,
      proxyAdmin: null,
      takeoverRiskScore: null,
      recommendedShield: null,
      rpcError,
    };
  }));

  return {
    network: 'Base Mainnet (8453)',
    rpcBatchSize: 1 + slots.length,
    upgradeableCount: protocols.filter((p) => p.upgradeable).length,
    checkedAt: new Date().toISOString(),
    protocols,
  };
}

async function getNetworkTelemetry() {
  const c = LIVE_PROOF.contracts;
  const xc = LIVE_PROOF.crossChainProof?.contracts;
  const dynamicShield = LIVE_PROOF.dynamicSubscribeProof?.contracts?.EthSepoliaDynamicShield;

  const ethCalls: Array<{ method: string; params: unknown[] }> = [{ method: 'eth_blockNumber', params: [] }];
  if (xc) {
    ethCalls.push(
      { method: 'eth_call', params: [{ to: xc.EthSepoliaShield, data: SEL_INCIDENT_COUNT }, 'latest'] },
      { method: 'eth_call', params: [{ to: xc.EthSepoliaTreasuryVault, data: SEL_VAULT_FROZEN }, 'latest'] },
      { method: 'eth_getBalance', params: [LIVE_PROOF.safeHarbor, 'latest'] }
    );
  }

  const [base, lasna, eth, dynamic] = await Promise.allSettled([
    rpcBatch(BASE_SEPOLIA_RPCS, [
      { method: 'eth_blockNumber', params: [] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelShield, data: SEL_INCIDENT_COUNT }, 'latest'] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelRegistry, data: SEL_ENROLLED_COUNT }, 'latest'] },
      { method: 'eth_call', params: [{ to: c.MonitoredDeFiVault, data: SEL_VAULT_FROZEN }, 'latest'] },
      { method: 'eth_getBalance', params: [LIVE_PROOF.safeHarbor, 'latest'] },
      { method: 'eth_getBalance', params: [c.FlashSentinelShield, 'latest'] },
    ]),
    rpcBatch(LASNA_RPC, [
      { method: 'eth_blockNumber', params: [] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelReactive, data: SEL_EVALUATED_LOGS }, 'latest'] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelReactive, data: SEL_CALLBACKS_REQ }, 'latest'] },
      { method: 'eth_call', params: [{ to: c.FlashSentinelReactive, data: SEL_BENIGN_IGNORED }, 'latest'] },
      { method: 'eth_getBalance', params: [c.FlashSentinelReactive, 'latest'] },
    ]),
    rpcBatch(ETH_SEPOLIA_RPCS, ethCalls),
    dynamicShield
      ? rpcCall(ETH_SEPOLIA_RPCS, 'eth_call', [{ to: dynamicShield, data: SEL_INCIDENT_COUNT }, 'latest'])
      : null,
  ]);

  const [baseBlockHex, shieldIncHex, enrolledHex, frozenHex, safeBalHex, shieldBalHex] =
    base.status === 'fulfilled' ? base.value : [];
  const [lasnaBlockHex, evalLogsHex, cbReqHex, benignHex, reactiveBalHex] =
    lasna.status === 'fulfilled' ? lasna.value : [];
  const [ethBlockHex, ethShieldIncHex, ethVaultFrozenHex, ethSafeBalHex] =
    eth.status === 'fulfilled' ? eth.value : [];
  const baseBlock = hexToDec(baseBlockHex);
  const lasnaBlock = hexToDec(lasnaBlockHex);
  const ethBlock = hexToDec(ethBlockHex);
  const baseFrozen = hexToDec(frozenHex);
  const ethFrozen = hexToDec(ethVaultFrozenHex);
  const baseIncidents = hexToDec(shieldIncHex);
  const ethIncidents = hexToDec(ethShieldIncHex);
  const dynamicVaultIncidents = dynamic.status === 'fulfilled' ? hexToDec(dynamic.value) : null;
  const evaluatedLogs = hexToDec(evalLogsHex);

  const status = {
    version: '6.0.0-omni-apex',
    baseSepolia: {
      chainId: 84532,
      blockTimeMs: 200,
      callbackProxy: '0x476F44b11F5C942c58f4c8E3d0300E5710743585',
      latestBlock: baseBlock,
      status: baseBlock === null ? 'DEGRADED' : 'ONLINE',
      rpcError: base.status === 'rejected' ? String(base.reason) : null,
    },
    reactiveLasna: {
      chainId: 5318007,
      blockTimeMs: 1000,
      systemContract: '0x8888888888888888888888888888888888888888',
      latestBlock: lasnaBlock,
      status: lasnaBlock === null ? 'DEGRADED' : 'ONLINE',
      rpcError: lasna.status === 'rejected' ? String(lasna.reason) : null,
    },
    ethSepolia: {
      chainId: 11155111,
      blockTimeMs: 12000,
      callbackProxy: '0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4',
      latestBlock: ethBlock,
      status: ethBlock === null ? 'DEGRADED' : 'ONLINE',
      rpcError: eth.status === 'rejected' ? String(eth.reason) : null,
      crossChainIncidents: ethIncidents,
      l1TreasuryFrozen: ethFrozen === 0 || ethFrozen === 1 ? ethFrozen === 1 : null,
      l1SafeHarborBalanceWei: hexToWeiString(ethSafeBalHex),
    },
    liveOnChainState: {
      reactiveEvaluatedLogs: evaluatedLogs,
      reactiveCallbacksRequested: hexToDec(cbReqHex),
      reactiveBenignIgnored: hexToDec(benignHex),
      reactiveBalanceWei: hexToWeiString(reactiveBalHex),
      shieldIncidentsMitigated: baseIncidents,
      registryEnrolledVaults: hexToDec(enrolledHex),
      vaultCurrentlyFrozen: baseFrozen === 0 || baseFrozen === 1 ? baseFrozen === 1 : null,
      safeHarborBalanceWei: hexToWeiString(safeBalHex),
      shieldGasReserveWei: hexToWeiString(shieldBalHex),
      verifiedViaLiveRpc: [baseBlock, lasnaBlock, ethBlock, evaluatedLogs, baseIncidents, ethIncidents, dynamicVaultIncidents]
        .every((value) => value !== null),
    },
    proof: LIVE_PROOF,
    timestamp: new Date().toISOString(),
  };
  return { status, dynamicVaultIncidents };
}

async function readOnChainIncidents() {
  const typeNames: Record<number, string> = {
    1: 'EIP-1967 Proxy Upgrade',
    2: 'ProxyAdmin Takeover',
    3: 'Rapid Liquidity Drain',
  };
  const decodeList = (arr: unknown[], network: string) =>
    arr.map((h, idx) => {
      if (typeof h !== 'string' || h.length < 2 + 11 * 64 || !/^0x[0-9a-f]+$/i.test(h)) {
        throw new Error(network + ' incident ' + idx + ' unavailable');
      }
      const hex = h.slice(2);
      const w = (k: number) => hex.slice(k * 64, (k + 1) * 64);
      const tType = parseInt(w(3), 16);
      const originTimestamp = parseInt(w(5), 16);
      return {
        index: idx,
        network,
        incidentId: '0x' + w(0),
        vault: '0x' + w(1).slice(24),
        safeHarbor: '0x' + w(2).slice(24),
        threatType: tType,
        threatLabel: typeNames[tType] || `Vector #${tType}`,
        threatScore: parseInt(w(4), 16),
        originTimestamp,
        reactiveTimestamp: parseInt(w(6), 16),
        callbackTimestamp: parseInt(w(7), 16),
        endToEndSeconds: parseInt(w(8), 16),
        latencyBasis: originTimestamp === 0
          ? 'Lasna → Callback (on-chain Shield record)'
          : 'Origin → Callback (block delta)',
        evacuatedWei: BigInt('0x' + w(9)).toString(),
        evidenceHash: '0x' + w(10),
      };
    });

  const readShield = async (address: string | undefined, rpcs: string[], network: string, maxRows: number) => {
    if (!address) throw new Error(network + ' shield address unavailable');
    const countHex = await rpcCall(rpcs, 'eth_call', [{ to: address, data: SEL_INCIDENT_COUNT }, 'latest']);
    const count = hexToDec(countHex);
    if (count === null) throw new Error(network + ' incident count unavailable');
    const calls = Array.from({ length: Math.min(maxRows, count) }, (_, i) => ({
      method: 'eth_call',
      params: [{ to: address, data: SEL_GET_INCIDENT + i.toString(16).padStart(64, '0') }, 'latest'],
    }));
    return decodeList(await rpcBatch(rpcs, calls), network);
  };

  const shield = LIVE_PROOF.contracts.FlashSentinelShield;
  const ethShield = LIVE_PROOF.crossChainProof?.contracts?.EthSepoliaShield;
  const ethDynamicShield = LIVE_PROOF.dynamicSubscribeProof?.contracts?.EthSepoliaDynamicShield;
  const [base, ethCross, ethDynamic] = await Promise.allSettled([
    readShield(shield, BASE_SEPOLIA_RPCS, 'Base Sepolia (84532)', 20),
    readShield(ethShield, ETH_SEPOLIA_RPCS, 'Ethereum Sepolia (11155111 · L1 Cross-Chain)', 10),
    readShield(ethDynamicShield, ETH_SEPOLIA_RPCS, 'Ethereum Sepolia (11155111 · Dynamic Vault)', 10),
  ]);
  if (base.status === 'rejected') throw base.reason;

  const crossChainProof = LIVE_PROOF.crossChainProof?.execution;
  const crossIncidents = ethCross.status === 'fulfilled'
    ? ethCross.value.map((incident) =>
        crossChainProof && incident.incidentId === crossChainProof.incidentId &&
        incident.callbackTimestamp === crossChainProof.callbackTimestamp &&
        incident.originTimestamp === 0
          ? {
              ...incident,
              originToCallbackSeconds: incident.callbackTimestamp - crossChainProof.originTimestamp,
              originToCallbackBasis: 'Origin → Callback (proof receipt block timestamps)',
            }
          : incident
      )
    : [];
  const dynamicIncidents = ethDynamic.status === 'fulfilled' ? ethDynamic.value : [];
  const incidents = [...crossIncidents, ...dynamicIncidents, ...base.value];

  return {
    shield,
    ethSepoliaShield: ethShield ?? null,
    ethSepoliaDynamicShield: ethDynamicShield ?? null,
    count: incidents.length,
    incidents,
    ethereumSepoliaError: ethCross.status === 'rejected' ? String(ethCross.reason) : null,
    ethereumSepoliaDynamicError: ethDynamic.status === 'rejected' ? String(ethDynamic.reason) : null,
    readDirectlyFromEvmStorage: true,
  };
}

async function verifyAllLiveProofs() {
  const baseCalls: Array<{ method: string; params: unknown[] }> = [];
  const lasnaCalls: Array<{ method: string; params: unknown[] }> = [];
  const ethCalls: Array<{ method: string; params: unknown[] }> = [];
  const mapping: Array<{ scenarioId: string; hop: string; chain: 'base' | 'lasna' | 'eth'; hash: string; idx: number }> = [];

  for (const s of LIVE_PROOF.scenarios) {
    if (s.originTxHash) {
      mapping.push({ scenarioId: s.id, hop: 'origin', chain: 'base', hash: s.originTxHash, idx: baseCalls.length });
      baseCalls.push({ method: 'eth_getTransactionReceipt', params: [s.originTxHash] });
    }
    if (s.reactiveTxHash) {
      mapping.push({ scenarioId: s.id, hop: 'reactive', chain: 'lasna', hash: s.reactiveTxHash, idx: lasnaCalls.length });
      lasnaCalls.push({ method: 'eth_getTransactionReceipt', params: [s.reactiveTxHash] });
    }
    if (s.callbackTxHash) {
      mapping.push({ scenarioId: s.id, hop: 'callback', chain: 'base', hash: s.callbackTxHash, idx: baseCalls.length });
      baseCalls.push({ method: 'eth_getTransactionReceipt', params: [s.callbackTxHash] });
    }
  }

  const xc = LIVE_PROOF.crossChainProof?.execution;
  if (xc?.originTxHash) {
    mapping.push({ scenarioId: xc.id, hop: 'origin', chain: 'base', hash: xc.originTxHash, idx: baseCalls.length });
    baseCalls.push({ method: 'eth_getTransactionReceipt', params: [xc.originTxHash] });
    if (xc.reactiveTxHash) {
      mapping.push({ scenarioId: xc.id, hop: 'reactive', chain: 'lasna', hash: xc.reactiveTxHash, idx: lasnaCalls.length });
      lasnaCalls.push({ method: 'eth_getTransactionReceipt', params: [xc.reactiveTxHash] });
    }
    if (xc.callbackTxHash) {
      mapping.push({ scenarioId: xc.id, hop: 'callback', chain: 'eth', hash: xc.callbackTxHash, idx: ethCalls.length });
      ethCalls.push({ method: 'eth_getTransactionReceipt', params: [xc.callbackTxHash] });
    }
  }

  const dt = LIVE_PROOF.dynamicSubscribeProof?.transactions;
  if (dt?.enrollVault2TxHash) {
    mapping.push({ scenarioId: 'dynamic-runtime-subscribe-vault2', hop: 'enroll-vault2', chain: 'eth', hash: dt.enrollVault2TxHash, idx: ethCalls.length });
    ethCalls.push({ method: 'eth_getTransactionReceipt', params: [dt.enrollVault2TxHash] });
    if (dt.lasnaDynamicSubscribeTxHash) {
      mapping.push({ scenarioId: 'dynamic-runtime-subscribe-vault2', hop: 'auto-subscribe', chain: 'lasna', hash: dt.lasnaDynamicSubscribeTxHash, idx: lasnaCalls.length });
      lasnaCalls.push({ method: 'eth_getTransactionReceipt', params: [dt.lasnaDynamicSubscribeTxHash] });
    }
    if (dt.vault2AttackTxHash) {
      mapping.push({ scenarioId: 'dynamic-runtime-subscribe-vault2', hop: 'origin-attack', chain: 'eth', hash: dt.vault2AttackTxHash, idx: ethCalls.length });
      ethCalls.push({ method: 'eth_getTransactionReceipt', params: [dt.vault2AttackTxHash] });
    }
    if (dt.lasnaThreatDetectedTxHash) {
      mapping.push({ scenarioId: 'dynamic-runtime-subscribe-vault2', hop: 'reactive-detect', chain: 'lasna', hash: dt.lasnaThreatDetectedTxHash, idx: lasnaCalls.length });
      lasnaCalls.push({ method: 'eth_getTransactionReceipt', params: [dt.lasnaThreatDetectedTxHash] });
    }
    if (dt.ethSepoliaEvacuationCallbackTxHash) {
      mapping.push({ scenarioId: 'dynamic-runtime-subscribe-vault2', hop: 'evacuation-callback', chain: 'eth', hash: dt.ethSepoliaEvacuationCallbackTxHash, idx: ethCalls.length });
      ethCalls.push({ method: 'eth_getTransactionReceipt', params: [dt.ethSepoliaEvacuationCallbackTxHash] });
    }
  }

  const [baseReceipts, lasnaReceipts, ethReceipts] = await Promise.all([
    rpcBatch(BASE_SEPOLIA_RPCS, baseCalls),
    rpcBatch(LASNA_RPC, lasnaCalls),
    rpcBatch(ETH_SEPOLIA_RPCS, ethCalls),
  ]);

  const verified = mapping.map((m) => {
    const rec = m.chain === 'base' ? baseReceipts[m.idx] : m.chain === 'lasna' ? lasnaReceipts[m.idx] : ethReceipts[m.idx];
    const receipt = typeof rec === 'object' && rec !== null ? rec : {};
    const status = 'status' in receipt && typeof receipt.status === 'string' ? receipt.status : 'MISSING';
    const blockNumber = hexToDec('blockNumber' in receipt ? receipt.blockNumber : null);
    const gasUsed = hexToDec('gasUsed' in receipt ? receipt.gasUsed : null);
    const logsCount = 'logs' in receipt && Array.isArray(receipt.logs) ? receipt.logs.length : null;
    const hashMatches = 'transactionHash' in receipt && typeof receipt.transactionHash === 'string' &&
      receipt.transactionHash.toLowerCase() === m.hash.toLowerCase();
    const hasBlockHash = 'blockHash' in receipt && isStorageWord(receipt.blockHash);
    return {
      scenarioId: m.scenarioId,
      hop: m.hop,
      network: m.chain === 'base' ? 'Base Sepolia (84532)' : m.chain === 'lasna' ? 'Reactive Lasna Omni (5318007)' : 'Ethereum Sepolia (11155111)',
      txHash: m.hash,
      confirmed: status === '0x1' && hashMatches && hasBlockHash &&
        blockNumber !== null && gasUsed !== null && logsCount !== null,
      status,
      blockNumber,
      gasUsed,
      logsCount,
    };
  });

  const confirmedCount = verified.filter((v) => v.confirmed).length;
  return {
    allConfirmed: confirmedCount === verified.length && verified.length > 0,
    confirmedCount,
    totalChecked: verified.length,
    checkedAt: new Date().toISOString(),
    receipts: verified,
  };
}

function renderHtml({ status: telemetry, dynamicVaultIncidents }: Awaited<ReturnType<typeof getNetworkTelemetry>>): string {
  const s = telemetry.liveOnChainState;
  const baseMitigated = s.shieldIncidentsMitigated;
  const ethereumMitigated = telemetry.ethSepolia.crossChainIncidents;
  const totalMitigated = baseMitigated === null || ethereumMitigated === null || dynamicVaultIncidents === null
    ? '—'
    : baseMitigated + ethereumMitigated + dynamicVaultIncidents;
  const xc = telemetry.proof.crossChainProof;
  const xExec = xc?.execution;
  const ds = telemetry.proof.dynamicSubscribeProof;
  const dsTx = ds?.transactions;
  const baseRuns = telemetry.proof.scenarios.filter((run: any) => run.callbackTxHash &&
    Number.isFinite(run.endToEndSeconds));
  const baseSeconds = baseRuns.map((run: any) => run.endToEndSeconds);
  const baseWallClock = baseRuns.map((run: any) => run.wallClockLatencyMs).filter(Number.isFinite);
  const numberFormat = new Intl.NumberFormat('en-US');
  const dynamicSeconds = dsTx?.callbackTimestamp - dsTx?.originTimestamp;
  const dynamicBlocks = dsTx?.ethSepoliaEvacuationCallbackBlock - dsTx?.vault2AttackBlock;
  const measuredRoutes = [
    baseRuns.length > 0
      ? `Base Sepolia (n=${baseRuns.length}): ${Math.min(...baseSeconds)}s–${Math.max(...baseSeconds)}s on-chain`
        + (baseWallClock.length > 0
          ? ` / ${numberFormat.format(Math.min(...baseWallClock))}–${numberFormat.format(Math.max(...baseWallClock))} ms wall-clock (n=${baseWallClock.length})`
          : '')
      : '',
    Number.isFinite(xExec?.endToEndSeconds)
      ? `Base → Ethereum L1 (n=1): ${xExec.endToEndSeconds}s Origin → Callback`
      : '',
    Number.isFinite(dynamicSeconds) && Number.isFinite(dynamicBlocks)
      ? `Vault #2 (n=1): ${dynamicSeconds}s / ${dynamicBlocks} L1 block`
      : '',
  ].filter(Boolean);
  const totalTxCount = telemetry.proof.scenarios.reduce((acc: number, sc: any) => acc + 2 + (sc.callbackTxHash ? 1 : 0), 0)
    + (xExec?.originTxHash ? 1 : 0) + (xExec?.reactiveTxHash ? 1 : 0) + (xExec?.callbackTxHash ? 1 : 0)
    + (dsTx?.enrollVault2TxHash ? 1 : 0) + (dsTx?.lasnaDynamicSubscribeTxHash ? 1 : 0) + (dsTx?.vault2AttackTxHash ? 1 : 0) + (dsTx?.lasnaThreatDetectedTxHash ? 1 : 0) + (dsTx?.ethSepoliaEvacuationCallbackTxHash ? 1 : 0);

  const dynSubRow = dsTx?.enrollVault2TxHash
    ? `<tr style="background:rgba(56,189,248,0.06)">
        <td><span class="badge ok" style="margin-right:6px">DYNAMIC SUB</span><strong>Zero-Admin Self-Expanding Vault #2 (Auto <code>SYSTEM.subscribe()</code> in <code>react()</code> → Evacuated)</strong></td>
        <td><a href="https://sepolia.etherscan.io/tx/${dsTx.vault2AttackTxHash}" target="_blank" rel="noreferrer">${dsTx.vault2AttackTxHash.slice(0, 12)}…</a> <span class="sub">(Enroll: <a href="https://sepolia.etherscan.io/tx/${dsTx.enrollVault2TxHash}" target="_blank" rel="noreferrer">${dsTx.enrollVault2TxHash.slice(0, 8)}…</a>)</span></td>
        <td>${dsTx.lasnaDynamicSubscribeTxHash ? `<a href="https://lasna.reactscan.net/tx/${dsTx.lasnaDynamicSubscribeTxHash}" target="_blank" rel="noreferrer">${dsTx.lasnaDynamicSubscribeTxHash.slice(0, 10)}…</a> / <a href="https://lasna.reactscan.net/tx/${dsTx.lasnaThreatDetectedTxHash}" target="_blank" rel="noreferrer">${dsTx.lasnaThreatDetectedTxHash?.slice(0, 10)}…</a>` : '—'}</td>
        <td>${dsTx.ethSepoliaEvacuationCallbackTxHash ? `<a href="https://sepolia.etherscan.io/tx/${dsTx.ethSepoliaEvacuationCallbackTxHash}" target="_blank" rel="noreferrer">${dsTx.ethSepoliaEvacuationCallbackTxHash.slice(0, 12)}…</a> <span class="sub">(Eth L1)</span>` : '<span class="badge warn">Pending</span>'}</td>
        <td><strong>${dsTx.evacuatedWei ? (Number(dsTx.evacuatedWei) / 1e18).toFixed(4) + ' ETH rescued' : 'Auto-Protected'}</strong>${Number.isFinite(dynamicSeconds) && Number.isFinite(dynamicBlocks) ? ` · ${dynamicSeconds}s Origin → Callback (block delta · ${dynamicBlocks} L1 blk · ${dsTx.lasnaEnrollmentAdminTxCount} Lasna admin TXs)` : ''}</td>
        <td><span class="badge crit">100/100</span></td>
      </tr>`
    : '';

  const crossChainRow = dynSubRow + (xExec?.originTxHash
    ? `<tr style="background:rgba(0,245,212,0.06)">
        <td><span class="badge ok" style="margin-right:6px">3-CHAIN OMNI</span><strong>Base L2 (84532) Exploit → Eth L1 (11155111) Evacuation</strong></td>
        <td><a href="https://sepolia.basescan.org/tx/${xExec.originTxHash}" target="_blank" rel="noreferrer">${xExec.originTxHash.slice(0, 12)}…</a> <span class="sub">(Base)</span></td>
        <td>${xExec.reactiveTxHash ? `<a href="https://lasna.reactscan.net/tx/${xExec.reactiveTxHash}" target="_blank" rel="noreferrer">${xExec.reactiveTxHash.slice(0, 12)}…</a>` : '—'}</td>
        <td>${xExec.callbackTxHash ? `<a href="https://sepolia.etherscan.io/tx/${xExec.callbackTxHash}" target="_blank" rel="noreferrer">${xExec.callbackTxHash.slice(0, 12)}…</a> <span class="sub">(Eth L1)</span>` : '<span class="badge warn">Pending</span>'}</td>
        <td><strong>${xExec.evacuatedWei ? (Number(xExec.evacuatedWei) / 1e18).toFixed(4) + ' ETH rescued' : 'Cross-Chain'}</strong> · <strong>${xExec.endToEndSeconds}s Origin → Callback (block delta)</strong>${xExec.wallClockLatencyMs ? ` (${(xExec.wallClockLatencyMs / 1000).toFixed(2)}s wall-clock)` : ''}</td>
        <td><span class="badge crit">100/100</span></td>
      </tr>`
    : '');

  const proofRows = crossChainRow + (telemetry.proof.scenarios || [])
    .map((sc: any) => {
      const originLink = `https://sepolia.basescan.org/tx/${sc.originTxHash}`;
      const reactiveLink = sc.reactiveTxHash ? `https://lasna.reactscan.net/tx/${sc.reactiveTxHash}` : null;
      const cbLink = sc.callbackTxHash ? `https://sepolia.basescan.org/tx/${sc.callbackTxHash}` : null;
      const callbackFiltered = sc.callbackExpected === false;
      return `<tr>
        <td><strong>${sc.label}</strong></td>
        <td><a href="${originLink}" target="_blank" rel="noreferrer">${sc.originTxHash.slice(0, 12)}…</a></td>
        <td>${reactiveLink ? `<a href="${reactiveLink}" target="_blank" rel="noreferrer">${sc.reactiveTxHash.slice(0, 12)}…</a>` : '—'}</td>
        <td>${cbLink ? `<a href="${cbLink}" target="_blank" rel="noreferrer">${sc.callbackTxHash.slice(0, 12)}…</a>` : callbackFiltered ? '<span class="badge ok">Allowlisted</span>' : '<span class="badge warn">Callback unverified</span>'}</td>
        <td>${cbLink ? `<strong>${sc.endToEndSeconds == null ? 'Callback recorded' : sc.endToEndSeconds + 's Origin → Callback (block delta)'}</strong>${sc.wallClockLatencyMs == null ? '' : ' · ' + sc.wallClockLatencyMs + ' ms wall-clock'}${sc.baseSepoliaBlockDelta == null ? '' : ' · ' + sc.baseSepoliaBlockDelta + ' blocks'}` : callbackFiltered ? '<span class="badge ok">Filtered in react()</span>' : '—'}</td>
        <td>${Number.isFinite(sc.threatScore) ? `<span class="badge ${sc.threatScore === 0 ? 'ok' : 'crit'}">${sc.threatScore}/100</span>` : '—'}</td>
      </tr>`;
    })
    .join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>FlashSentinel — Reactive Omni Vault Protection</title>
<style>
  :root {
    --bg:#060a12; --surface:#0c1322; --surface2:#090f1b; --line:#1b283f; --line-hi:#2a3e60;
    --teal:#00f5d4; --teal-soft:rgba(0,245,212,.11);
    --cyan:#38bdf8; --warn:#f59e0b; --crit:#ff4d6d; --text:#f1f5f9; --muted:#94a3b8;
    --mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  }
  * { box-sizing:border-box; margin:0; padding:0; }
  body {
    background:
      radial-gradient(circle at 86% 6%, rgba(0,245,212,0.12), transparent 34%),
      radial-gradient(circle at 12% 22%, rgba(255,77,109,0.06), transparent 30%),
      var(--bg);
    color:var(--text); font-family:Inter,system-ui,-apple-system,Segoe UI,sans-serif; line-height:1.52;
  }
  .topbar {
    border-bottom:1px solid var(--line); background:rgba(6,10,18,.9); backdrop-filter:blur(10px);
    position:sticky; top:0; z-index:20;
  }
  .topbar-inner {
    max-width:1200px; margin:0 auto; padding:12px 20px;
    display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;
  }
  .brand-row { display:flex; align-items:center; gap:10px; flex-wrap:wrap; }
  .logo {
    width:34px; height:34px; border-radius:9px;
    background:linear-gradient(135deg,#00f5d4,#0ea5e9);
    display:grid; place-items:center; font-weight:900; color:#04101b; font-size:14px; font-family:var(--mono);
  }
  .pill {
    display:inline-flex; align-items:center; gap:7px; padding:4px 11px; border-radius:999px;
    border:1px solid rgba(0,245,212,.38); background:var(--teal-soft); color:#7efce8;
    font-size:11px; font-weight:700; letter-spacing:.04em; text-transform:uppercase; font-family:var(--mono); white-space:nowrap;
  }
  .dot { width:7px; height:7px; border-radius:50%; background:var(--teal); box-shadow:0 0 8px var(--teal); }
  .wrap { max-width:1200px; margin:0 auto; padding:22px 20px 64px; }
  h1 { font-size:clamp(28px,4vw,42px); line-height:1.12; margin:0 0 10px; letter-spacing:-.025em; font-weight:800; }
  .lead { color:#cbd5e1; font-size:15.5px; max-width:900px; }
  .grid-4 { display:grid; grid-template-columns:repeat(4, minmax(0, 1fr)); gap:12px; margin:18px 0; }
  @media (max-width: 960px) { .grid-4 { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
  @media (max-width: 540px) { .grid-4 { grid-template-columns:1fr; } }
  .grid-2 { display:grid; grid-template-columns:repeat(2, minmax(0, 1fr)); gap:16px; margin-top:14px; }
  @media (max-width: 820px) { .grid-2 { grid-template-columns:1fr; } }
  .card { background:var(--surface); border:1px solid var(--line); border-radius:13px; padding:18px; min-width:0; }
  .card.hl { border-color:rgba(0,245,212,.42); }
  .k { font-size:11px; color:var(--muted); text-transform:uppercase; letter-spacing:.05em; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .v { font-size:20px; font-weight:800; margin-top:4px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .sub { font-size:11.5px; color:#94a3b8; margin-top:4px; font-family:var(--mono); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .section { margin-top:18px; }
  h2 { font-size:17px; font-weight:800; margin-bottom:12px; display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:10px; }

  /* Interactive Animated 3-Hop Cross-Chain Pipeline */
  .pipeline { display:grid; grid-template-columns:1fr 36px 1fr 36px 1fr; gap:8px; align-items:center; }
  @media (max-width: 860px) { .pipeline { grid-template-columns:1fr; } .pipe-arrow { display:none; } }
  .hop-box {
    background:#080e1a; border:1px solid var(--line-hi); border-top:3px solid var(--teal);
    border-radius:11px; padding:14px; transition:all .28s ease; min-width:0;
  }
  .hop-box.active { border-color:var(--teal); box-shadow:0 0 24px rgba(0,245,212,.22); background:#0c1a2a; }
  .hop-box.alert { border-top-color:var(--crit); }
  .hop-box.alert.active { border-color:var(--crit); box-shadow:0 0 24px rgba(255,77,109,.25); }
  .pipe-arrow { text-align:center; font-family:var(--mono); font-size:18px; color:#38bdf8; font-weight:900; }

  .state-strip { display:grid; grid-template-columns:repeat(6, minmax(0, 1fr)); gap:10px; margin-top:10px; }
  @media (max-width: 1080px) { .state-strip { grid-template-columns:repeat(3, minmax(0, 1fr)); } }
  @media (max-width: 600px) { .state-strip { grid-template-columns:repeat(2, minmax(0, 1fr)); } }
  .stat-mini { background:#080e1a; border:1px solid var(--line); border-radius:10px; padding:11px 12px; min-width:0; }
  .stat-mini .val { font-size:18px; font-weight:800; color:var(--teal); margin-top:3px; font-family:var(--mono); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }

  .table-wrap { overflow-x:auto; }
  table { width:100%; border-collapse:collapse; font-size:12.5px; }
  th, td { text-align:left; padding:9px 10px; border-bottom:1px solid var(--line); vertical-align:middle; }
  th { color:var(--muted); font-size:11px; text-transform:uppercase; letter-spacing:.04em; white-space:nowrap; }
  a { color:var(--cyan); text-decoration:none; }
  a:hover { text-decoration:underline; }
  .badge { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:700; font-family:var(--mono); white-space:nowrap; }
  .badge.ok { background:var(--teal-soft); color:#5eead4; border:1px solid rgba(0,245,212,.38); }
  .badge.crit { background:rgba(255,77,109,.15); color:#fda4af; border:1px solid rgba(255,77,109,.4); }
  .badge.warn { background:rgba(245,158,11,.15); color:#fcd34d; border:1px solid rgba(245,158,11,.35); }
  .proof-summary { margin-top:12px; padding:10px 12px; border-radius:9px; white-space:normal; }
  .proof-details { margin-top:10px; color:var(--muted); font-size:12px; }
  .proof-details summary { cursor:pointer; }
  .form-row { display:flex; flex-wrap:wrap; gap:10px; margin-top:10px; }
  .presets { display:flex; flex-wrap:wrap; gap:7px; margin-top:10px; }
  .chip { background:#0a111f; border:1px solid var(--line-hi); color:#cbd5e1; border-radius:999px; padding:5px 11px; font-size:11.5px; cursor:pointer; font-weight:600; white-space:nowrap; }
  .chip:hover { border-color:var(--teal); color:var(--teal); }
  select, input[type="text"] { background:#050911; border:1px solid var(--line-hi); color:var(--text); border-radius:9px; padding:9px 12px; font-size:13.5px; }
  input[type="text"] { flex:1; min-width:250px; font-family:var(--mono); }
  input[type="range"] { width:100%; accent-color:#00f5d4; margin-top:6px; }
  button, a.btn-link {
    display:inline-flex; align-items:center; gap:6px;
    background:linear-gradient(135deg,#00f5d4,#0ea5e9); color:#04101b; border:none; border-radius:9px;
    padding:8px 14px; font-weight:800; cursor:pointer; font-size:12.5px; text-decoration:none; white-space:nowrap;
  }
  button.secondary, a.btn-link.secondary { background:#0d1729; color:#99f6e4; border:1px solid rgba(0,245,212,.38); }
  button:disabled { opacity:.5; cursor:not-allowed; }
  pre { background:#050911; border:1px solid var(--line); border-radius:10px; padding:13px; overflow:auto; font-size:11.5px; margin-top:10px; color:#cbd5e1; max-height:340px; font-family:var(--mono); }
  .footer { margin-top:34px; padding-top:16px; border-top:1px solid var(--line); display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px; font-size:12.5px; color:var(--muted); }
</style>
</head>
<body>
<div class="topbar">
  <div class="topbar-inner">
    <div class="brand-row">
      <div class="logo">FS</div>
      <strong style="font-size:17px;letter-spacing:-.02em">FlashSentinel</strong>
      <span class="pill"><span class="dot"></span>Reactive Omni · Base Sepolia, Lasna and Ethereum Sepolia</span>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button id="walletBtn" class="secondary">Connect MetaMask</button>
      <a href="https://github.com/duybao01/flashsentinel-reactive" target="_blank" rel="noreferrer" class="btn-link secondary">GitHub Repo</a>
      <a href="https://youtu.be/9ST2IjDw1gQ" target="_blank" rel="noreferrer" class="btn-link secondary">Demo Video</a>
    </div>
  </div>
</div>

<div class="wrap">
  <h1>Autonomous Cross-Chain Proxy &amp; Liquidity Evacuation Shield</h1>
  <p class="lead">
    <strong>Reactive Omni (<code>0x8888...8888</code>)</strong> circuit-breaker neutralizing <strong>EIP-1967 Proxy Upgrades</strong>, <strong>ProxyAdmin Takeovers</strong>, and <strong>Rapid Liquidity Drains</strong> across <strong>Base Sepolia (~200ms)</strong>, <strong>Reactive Lasna Omni</strong>, and <strong>Ethereum Sepolia L1 Treasury</strong> — measured in testnet demos at <strong>1s–2s Base L2</strong>, <strong>10s L2→L1</strong>, and <strong>12s from the Vault #2 trigger to callback</strong>.
  </p>

  <div class="grid-4">
    <div class="card">
      <div class="k">Base Sepolia (Origin / L2)</div>
      <div class="v" style="color:var(--teal)">${telemetry.baseSepolia.status} · #${telemetry.baseSepolia.latestBlock ?? '—'}</div>
      <div class="sub">Chain 84532 · 200 ms canonical blocks · 3/3 Exact</div>
    </div>
    <div class="card">
      <div class="k">Reactive Lasna Omni</div>
      <div class="v" style="color:var(--cyan)">${telemetry.reactiveLasna.status} · #${telemetry.reactiveLasna.latestBlock ?? '—'}</div>
      <div class="sub">Chain 5318007 · SYSTEM 0x8888…8888</div>
    </div>
    <div class="card hl">
      <div class="k">Ethereum Sepolia (L1 Dest)</div>
      <div class="v" style="color:#a78bfa">${telemetry.ethSepolia.status} · #${telemetry.ethSepolia.latestBlock ?? '—'}</div>
      <div class="sub">Chain 11155111 · 5/5 Exact · ${telemetry.ethSepolia.l1TreasuryFrozen === null ? 'STATE UNAVAILABLE' : telemetry.ethSepolia.l1TreasuryFrozen ? 'FROZEN ✓' : 'ACTIVE'}</div>
    </div>
    <div class="card">
      <div class="k">Verified On-Chain Proof</div>
      <div class="v" style="color:var(--teal)">1s–2s L2 · 10s L2→L1</div>
      <div class="sub">${totalTxCount} TX Receipts in Proof Ledger</div>
    </div>
  </div>

  <!-- INTERACTIVE ANIMATED 3-HOP CROSS-CHAIN PACKET FLOW -->
  <div class="section card">
    <h2>
      <span>Interactive 3-Hop Cross-Chain Execution Trace (L2 Exploit → Lasna Omni → L1/L2 Evacuation)</span>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button id="replayTraceBtn">Replay Attack Trace ▶</button>
        <button id="exportBundleBtn" class="secondary">Export Judge Proof JSON</button>
      </div>
    </h2>
    <p id="exportBundleStatus" role="status" class="sub"></p>
    <div class="pipeline">
      <div class="hop-box alert" id="hop1">
        <div class="k" style="color:var(--crit)">HOP 1 · BASE SEPOLIA (84532 · Origin Trigger)</div>
        <div style="font-size:15px;font-weight:800;margin:4px 0">Malicious EIP-1967 Signal</div>
        <div style="font-size:12.5px;color:#cbd5e1"><code>MonitoredDeFiVault</code> emits <code>Upgraded</code>, <code>AdminChanged</code>, or <code>LargeDrainDetected</code> with <code>block.timestamp</code>.</div>
        <div class="sub" id="hop1-stat" style="color:#fda4af">Origin Chain 84532 · ~200ms blocks</div>
      </div>
      <div class="pipe-arrow" id="arr1">──▶</div>
      <div class="hop-box" id="hop2">
        <div class="k" style="color:var(--cyan)">HOP 2 · REACTIVE LASNA (5318007 · react() / onlySystem)</div>
        <div style="font-size:15px;font-weight:800;margin:4px 0">Autonomous Omni Threat Engine</div>
        <div style="font-size:12.5px;color:#cbd5e1"><code>FlashSentinelReactive</code> (<code>onlySystem</code>) ignores allowlisted upgrades, routes cross-chain targets &amp; calls <code>requestCallbackV_1_0</code>.</div>
        <div class="sub" id="hop2-stat" style="color:#7dd3fc">Zero Off-Chain Bots · Dynamic Subscribe</div>
      </div>
      <div class="pipe-arrow" id="arr2">──▶</div>
      <div class="hop-box" id="hop3">
        <div class="k" style="color:var(--teal)">HOP 3 · DESTINATION SHIELD (84532 &amp; 11155111)</div>
        <div style="font-size:15px;font-weight:800;margin:4px 0">Atomic Freeze &amp; SafeHarbor Sweep</div>
        <div style="font-size:12.5px;color:#cbd5e1"><code>FlashSentinelShield</code> verifies Callback Proxy + Sender, freezes vault &amp; sweeps ETH directly to <code>SafeHarbor</code>.</div>
        <div class="sub" id="hop3-stat" style="color:#5eead4">Base L2: 1s–2s · L2→L1: 10s · DynSub: 12s</div>
      </div>
    </div>
  </div>

  <div class="section card">
    <h2>
      <span>On-Chain Contract State</span>
      <span class="badge ${s.verifiedViaLiveRpc ? 'ok' : 'warn'}">${s.verifiedViaLiveRpc ? 'LIVE 3-CHAIN RPC VERIFIED' : 'RPC PARTIAL'}</span>
    </h2>
    <div class="state-strip">
      <div class="stat-mini"><div class="k">Lasna evaluatedLogs</div><div class="val">${s.reactiveEvaluatedLogs ?? '—'}</div><div class="sub">FlashSentinelReactive</div></div>
      <div class="stat-mini"><div class="k">Omni Callbacks Fired</div><div class="val">${s.reactiveCallbacksRequested ?? '—'}</div><div class="sub">requestCallbackV_1_0</div></div>
      <div class="stat-mini"><div class="k">Allowlisted Upgrades Ignored</div><div class="val">${s.reactiveBenignIgnored ?? '—'}</div><div class="sub">Allowlist filter</div></div>
      <div class="stat-mini"><div class="k">L2 + L1 Mitigated</div><div class="val">${totalMitigated}</div><div class="sub">Base (${baseMitigated ?? '—'}) + Eth cross-chain (${ethereumMitigated ?? '—'}) + Eth dynamic (${dynamicVaultIncidents ?? '—'})</div></div>
      <div class="stat-mini"><div class="k">Vault Circuit-Breaker</div><div class="val" style="color:${s.vaultCurrentlyFrozen ? '#ff4d6d' : '#00f5d4'}">${s.vaultCurrentlyFrozen === null ? '—' : s.vaultCurrentlyFrozen ? 'FROZEN' : 'ACTIVE'}</div><div class="sub">L2 &amp; L1 Protected</div></div>
      <div class="stat-mini"><div class="k">L1 SafeHarbor Balance</div><div class="val">${telemetry.ethSepolia.l1SafeHarborBalanceWei ? (Number(telemetry.ethSepolia.l1SafeHarborBalanceWei) / 1e18).toFixed(4) + ' ETH' : '—'}</div><div class="sub">Ethereum Sepolia</div></div>
    </div>
  </div>

  <!-- LIVE 3-HOP EXECUTION PROOF TABLE -->
  <div class="section card">
    <h2>
      <span>Verified Multi-Chain Execution Ledger (Base Sepolia 84532 ↔ Lasna 5318007 ↔ Eth Sepolia 11155111)</span>
      <button id="verifyProofsBtn" class="secondary">Verify All ${totalTxCount} TX Receipts Live On-Chain</button>
    </h2>
    <div class="table-wrap">
      <table>
        <thead>
          <tr><th>Defense Scenario</th><th>Origin TX</th><th>Reactive TX (Lasna)</th><th>Callback TX (Dest)</th><th>Measured Impact &amp; Latency</th><th>Score</th></tr>
        </thead>
        <tbody>${proofRows}</tbody>
      </table>
    </div>
    <div id="proofVerifySummary" role="status"></div>
    <details id="proofVerifyDetails" class="proof-details" hidden>
      <summary>Raw verification JSON</summary>
      <pre id="proofVerifyOut"></pre>
    </details>
  </div>

  <!-- INTERACTIVE EXPLOIT LOSS SIMULATOR -->
  <div class="section card">
    <h2>Illustrative Sensitivity Model (Assumed Parameters — Not a Live Keeper Benchmark)</h2>
    ${measuredRoutes.length ? `<p class="sub" style="margin:0 0 14px"><strong>Measured testnet runs</strong> · ${measuredRoutes.join(' · ')}</p>` : ''}
    <div class="grid-2">
      <div>
        <div class="k">Protected Vault TVL: <strong id="tvlLabel" style="color:#fff">\$10,000,000</strong></div>
        <input type="range" id="tvlRange" min="100000" max="50000000" step="100000" value="10000000" />
        <div class="k" style="margin-top:14px">Exploit Drain Speed: <strong id="drainLabel" style="color:#fff">1.2% TVL / 200 ms interval</strong></div>
        <input type="range" id="drainRange" min="0.2" max="5.0" step="0.1" value="1.2" />
        <div id="simStats" style="margin-top:14px;font-size:13.5px;color:#cbd5e1"></div>
      </div>
      <div>
        <svg id="simChart" viewBox="0 0 520 195" style="width:100%;height:auto;background:#050911;border:1px solid var(--line);border-radius:10px"></svg>
      </div>
    </div>
  </div>

  <!-- LIVE EVM STORAGE INCIDENT LEDGER -->
  <div class="section card">
    <h2>
      <span>Live On-Chain Storage Ledger (<code>getIncident()</code> on Base, Ethereum Cross-Chain, and Dynamic Vault Shields)</span>
      <button id="reloadIncidentsBtn" class="secondary">Reload EVM Storage</button>
    </h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Network</th><th>Threat Vector</th><th>Score</th><th>On-Chain Latency</th><th>Evacuated (wei)</th><th>Incident ID &amp; Evidence</th></tr></thead>
        <tbody id="evmIncidentsBody"><tr><td colspan="6" style="color:var(--muted)">Decoding FlashSentinelShield EVM storage from Base Sepolia &amp; Ethereum Sepolia...</td></tr></tbody>
      </table>
    </div>
  </div>

  <!-- 8/8 SOURCIFY VERIFIED CONTRACTS (11 LIVE CONTRACTS) -->
  <div class="section card">
    <h2>Live Deployed 2026 Reactive Omni Contracts (11 Deployed · 8/8 Sourcify EXACT_MATCH Verified)</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Contract</th><th>Network</th><th>Address &amp; Sourcify Verification</th></tr></thead>
        <tbody>
          <tr><td><strong>MonitoredDeFiVault</strong> (Origin EIP-1967)</td><td>Base Sepolia (84532)</td><td><a href="https://sepolia.basescan.org/address/${telemetry.proof.contracts.MonitoredDeFiVault}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.MonitoredDeFiVault}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.MonitoredDeFiVault}" target="_blank" rel="noreferrer">Sourcify Exact ✓</a></td></tr>
          <tr><td><strong>FlashSentinelRegistry</strong> (Policy Hub)</td><td>Base Sepolia (84532)</td><td><a href="https://sepolia.basescan.org/address/${telemetry.proof.contracts.FlashSentinelRegistry}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.FlashSentinelRegistry}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.FlashSentinelRegistry}" target="_blank" rel="noreferrer">Sourcify Exact ✓</a></td></tr>
          <tr><td><strong>FlashSentinelShield</strong> (L2 AbstractCallback)</td><td>Base Sepolia (84532)</td><td><a href="https://sepolia.basescan.org/address/${telemetry.proof.contracts.FlashSentinelShield}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.FlashSentinelShield}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/84532/${telemetry.proof.contracts.FlashSentinelShield}" target="_blank" rel="noreferrer">Sourcify Exact ✓</a></td></tr>
          <tr><td><strong>FlashSentinelReactive</strong> (L2→L2 Sentinel)</td><td>Reactive Lasna (5318007)</td><td><a href="https://lasna.reactscan.net/address/${telemetry.proof.contracts.FlashSentinelReactive}" target="_blank" rel="noreferrer"><code>${telemetry.proof.contracts.FlashSentinelReactive}</code></a> · <span class="badge ok">Live Omni</span></td></tr>
          ${xc ? `
          <tr><td><strong>CrossChainReactive</strong> (Base L2 → Eth L1)</td><td>Reactive Lasna (5318007)</td><td><a href="https://lasna.reactscan.net/address/${xc.contracts.LasnaCrossChainReactive}" target="_blank" rel="noreferrer"><code>${xc.contracts.LasnaCrossChainReactive}</code></a> · <span class="badge ok">3-Chain Route</span></td></tr>
          <tr><td><strong>L1 Companion Treasury Vault</strong></td><td>Eth Sepolia (11155111)</td><td><a href="https://sepolia.etherscan.io/address/${xc.contracts.EthSepoliaTreasuryVault}" target="_blank" rel="noreferrer"><code>${xc.contracts.EthSepoliaTreasuryVault}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${xc.contracts.EthSepoliaTreasuryVault}" target="_blank" rel="noreferrer">Sourcify Exact ✓</a></td></tr>
          <tr><td><strong>L1 FlashSentinelRegistry</strong></td><td>Eth Sepolia (11155111)</td><td><a href="https://sepolia.etherscan.io/address/${xc.contracts.EthSepoliaRegistry}" target="_blank" rel="noreferrer"><code>${xc.contracts.EthSepoliaRegistry}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${xc.contracts.EthSepoliaRegistry}" target="_blank" rel="noreferrer">Sourcify Exact ✓</a></td></tr>
          <tr><td><strong>L1 FlashSentinelShield</strong></td><td>Eth Sepolia (11155111)</td><td><a href="https://sepolia.etherscan.io/address/${xc.contracts.EthSepoliaShield}" target="_blank" rel="noreferrer"><code>${xc.contracts.EthSepoliaShield}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${xc.contracts.EthSepoliaShield}" target="_blank" rel="noreferrer">Sourcify Exact ✓</a></td></tr>
          ` : ''}
          ${ds ? `
          <tr><td><strong>DynamicReactive</strong> (Runtime <code>SYSTEM.subscribe()</code>)</td><td>Reactive Lasna (5318007)</td><td><a href="https://lasna.reactscan.net/address/${ds.contracts.LasnaDynamicReactive}" target="_blank" rel="noreferrer"><code>${ds.contracts.LasnaDynamicReactive}</code></a> · <span class="badge ok">Self-Expanding</span></td></tr>
          <tr><td><strong>DynamicShield</strong> (Post-Deploy Evacuation)</td><td>Eth Sepolia (11155111)</td><td><a href="https://sepolia.etherscan.io/address/${ds.contracts.EthSepoliaDynamicShield}" target="_blank" rel="noreferrer"><code>${ds.contracts.EthSepoliaDynamicShield}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${ds.contracts.EthSepoliaDynamicShield}" target="_blank" rel="noreferrer">Sourcify Exact ✓</a></td></tr>
          <tr><td><strong>Post-Deployment Vault #2</strong> (0-Admin Onboard)</td><td>Eth Sepolia (11155111)</td><td><a href="https://sepolia.etherscan.io/address/${ds.contracts.EthSepoliaVault2}" target="_blank" rel="noreferrer"><code>${ds.contracts.EthSepoliaVault2}</code></a> · <a class="badge ok" href="https://repo.sourcify.dev/11155111/${ds.contracts.EthSepoliaVault2}" target="_blank" rel="noreferrer">Sourcify Exact ✓</a></td></tr>
          ` : ''}
          <tr><td><strong>Immutable SafeHarbor Wallet</strong></td><td>Base + Eth Sepolia</td><td><a href="https://sepolia.etherscan.io/address/${telemetry.proof.safeHarbor}" target="_blank" rel="noreferrer"><code>${telemetry.proof.safeHarbor}</code></a></td></tr>
        </tbody>
      </table>
    </div>
  </div>

  <!-- BASE MAINNET PROXY INSPECTION -->
  <div class="section card">
    <h2>
      <span>Base Mainnet Proxy Inspection</span>
      <button id="reloadRadarBtn" class="secondary">Rescan Base Mainnet Live</button>
    </h2>
    <div id="mainnetRadarSummary" role="status"></div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Protocol (Base Mainnet 8453)</th><th>Proxy Standard</th><th>Implementation Slot</th><th>Takeover Risk</th><th>Recommended Reactive Policy</th><th>Action</th></tr></thead>
        <tbody id="mainnetRadarBody"><tr><td colspan="6" style="color:var(--muted)">Checking Base Mainnet proxy slots with parallel per-protocol RPC batches…</td></tr></tbody>
      </table>
    </div>
  </div>

  <!-- MULTI-CHAIN EIP-1967 PROXY SCANNER -->
  <div class="section card">
    <h2>Multi-Chain EIP-1967 Proxy Pre-Audit Scanner &amp; Live Registry Enroller</h2>
    <p style="color:var(--muted);font-size:13.5px">Inspect live proxy storage slots and preview a monitoring policy. Generate enrollment calldata for supported testnets.</p>
    <div class="presets">
      <button class="chip" data-chain="base" data-addr="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913">Base Mainnet USDC Proxy</button>
      <button class="chip" data-chain="base-sepolia" data-addr="${telemetry.proof.contracts.MonitoredDeFiVault}">Base Sepolia Live Vault</button>
      ${xc ? `<button class="chip" data-chain="eth-sepolia" data-addr="${xc.contracts.EthSepoliaTreasuryVault}">Eth Sepolia L1 Treasury Vault</button>` : ''}
      <button class="chip" data-chain="ethereum" data-addr="0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48">Ethereum Mainnet USDC Proxy</button>
    </div>
    <div class="form-row">
      <select id="chain">
        <option value="base">Base Mainnet (8453)</option>
        <option value="base-sepolia">Base Sepolia (84532)</option>
        <option value="eth-sepolia">Ethereum Sepolia (11155111)</option>
        <option value="unichain-sepolia">Unichain Sepolia (1301)</option>
        <option value="ethereum">Ethereum Mainnet (1)</option>
      </select>
      <input type="text" id="addr" value="0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" placeholder="0x Contract Address..." />
      <button id="scanBtn">Inspect Proxy Slots Live</button>
      <button id="enrollBtn" class="secondary" disabled>Enroll Live via MetaMask</button>
    </div>
    <p id="enrollNotice" class="sub" style="margin-top:8px" role="status">Read-only inspection. Live enrollment is testnet-only (Base Sepolia and Ethereum Sepolia).</p>
    <pre id="out">Click "Inspect Proxy Slots Live" to query real EIP-1967 / Beacon / OZ Legacy storage slots...</pre>
  </div>

  <!-- DROP-IN SOLIDITY SDK -->
  <div class="section card">
    <h2>
      <span>Solidity Vault Integration (<code>IFlashSentinelGuard.sol</code>)</span>
      <span class="badge ok">Zero Off-Chain Infra · Self-Expanding Registry</span>
    </h2>
    <p style="color:var(--muted);font-size:13px">On supported testnets, the vault owner calls <code>Registry.enrollVault()</code>. Reactive Lasna watches registration events and subscribes to supported vault events.</p>
    <pre style="margin-top:8px;color:#7efce8">// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import {FlashSentinelProtected} from "./contracts/interfaces/IFlashSentinelGuard.sol";

contract MyDeFiVault is FlashSentinelProtected {
    address public immutable owner;

    constructor(address shield, address safeHarbor) FlashSentinelProtected(shield, safeHarbor) {
        owner = msg.sender;
    }

    function deposit() external payable whenNotSentinelFrozen {}
}</pre>
  </div>

  <div class="footer">
    <div>Built by <strong>TrustLens Labs</strong></div>
    <div>Telemetry: <a href="/api/status">/api/status</a> · Receipts: <a href="/api/verify-proofs">/api/verify-proofs</a> · Base Radar: <a href="/api/mainnet-radar">/api/mainnet-radar</a> · EVM Storage: <a href="/api/incidents">/api/incidents</a></div>
  </div>
</div>
<script>
let lastInspect = null;
let scanRequest = 0;
let enrolling = false;
const ENROLLMENT_NETWORKS = ${JSON.stringify(ENROLLMENT_NETWORKS)};
const chainSelect = document.getElementById('chain');
const addressInput = document.getElementById('addr');
const enrollBtn = document.getElementById('enrollBtn');
const out = document.getElementById('out');

function updateEnrollment() {
  const network = ENROLLMENT_NETWORKS[chainSelect.value];
  enrollBtn.disabled = enrolling || !network || !lastInspect?.recommendedPolicy?.enrollVaultCalldata;
  document.getElementById('enrollNotice').textContent = network
    ? 'Testnet enrollment on ' + network.label + '. Scan a compatible vault to prepare calldata.'
    : 'Read-only inspection. Live enrollment is testnet-only (Base Sepolia and Ethereum Sepolia).';
}

function resetInspection() {
  scanRequest += 1;
  lastInspect = null;
  updateEnrollment();
  out.textContent = 'Click "Inspect Proxy Slots Live" to inspect the selected address.';
}

chainSelect.addEventListener('change', resetInspection);
addressInput.addEventListener('input', resetInspection);

async function readApiJson(response) {
  const data = await response.json();
  if (!response.ok || data.error) {
    throw new Error(new URL(response.url).pathname + ': ' + (data.error || 'HTTP ' + response.status));
  }
  return data;
}

// Interactive 3-Hop Packet Trace Animation (uses verified on-chain receipts & block deltas)
document.getElementById('replayTraceBtn').addEventListener('click', () => {
  const hops = ['hop1', 'hop2', 'hop3'];
  hops.forEach((h) => document.getElementById(h).classList.remove('active'));
  document.getElementById('hop1').classList.add('active');
  document.getElementById('hop1-stat').textContent = 'Base #67792416: Upgraded(0x…dEaD) · Cross-Chain #67793086: Upgraded(0x…bEEF)';
  setTimeout(() => {
    document.getElementById('hop2').classList.add('active');
    document.getElementById('hop2-stat').textContent = 'Lasna react(): ThreatScore=100 → SYSTEM.requestCallbackV_1_0 (0 off-chain bots)';
  }, 600);
  setTimeout(() => {
    document.getElementById('hop3').classList.add('active');
    document.getElementById('hop3-stat').textContent = 'Verified: 1s–2s Base L2 · 10s L2→L1 · 12s DynSub (Origin→Callback block delta)';
  }, 1300);
});

document.getElementById('exportBundleBtn').addEventListener('click', async ({ currentTarget: button }) => {
  const feedback = document.getElementById('exportBundleStatus');
  button.disabled = true;
  feedback.textContent = 'Collecting live judge proofs…';
  try {
    const [status, proofs, incidents, radarResponse] = await Promise.all([
      fetch('/api/status').then(readApiJson),
      fetch('/api/verify-proofs').then(readApiJson),
      fetch('/api/incidents').then(readApiJson),
      fetch('/api/mainnet-radar'),
    ]);
    const mainnetRadar = { ...await readApiJson(radarResponse), cache: radarResponse.headers.get('X-Radar-Cache') };
    const blob = new Blob([JSON.stringify({ status, proofs, incidents, mainnetRadar }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = 'flashsentinel-v6-judge-proof-bundle.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    feedback.textContent = 'Judge proof bundle download started.';
  } catch (error) {
    feedback.textContent = 'Export failed: ' + error.message;
  } finally {
    button.disabled = false;
  }
});

function updateSimulator() {
  const tvl = Number(document.getElementById('tvlRange').value);
  const drainPctPerBlk = Number(document.getElementById('drainRange').value);
  document.getElementById('tvlLabel').textContent = '$' + tvl.toLocaleString('en-US');
  document.getElementById('drainLabel').textContent = drainPctPerBlk.toFixed(1) + '% TVL / 200 ms interval';
  const modes = [
    { name: 'Shield scenario (assume 1.0s · 5 intervals)', intervals: 5, color: '#00f5d4' },
    { name: 'Keeper scenario (assume 45s · 225 intervals)', intervals: 225, color: '#f59e0b' },
    { name: 'Multisig scenario (assume 15m · 4,500 intervals)', intervals: 4500, color: '#ff4d6d' },
  ];
  const rows = modes.map((m) => {
    const lostFrac = Math.min(1, (m.intervals * drainPctPerBlk) / 100);
    const saved = Math.round(tvl * (1 - lostFrac));
    return { ...m, saved, savedPct: Math.round((1 - lostFrac) * 100) };
  });
  const savedDelta = rows[0].saved - rows[1].saved;
  document.getElementById('simStats').innerHTML =
    'Modeled funds remaining at the assumed 1.0s response: <strong style="color:#00f5d4">$' +
    rows[0].saved.toLocaleString('en-US') + ' (' + rows[0].savedPct + '%)</strong>. The gap between the 1.0s and 45s scenarios is <strong style="color:#38bdf8">$' +
    savedDelta.toLocaleString('en-US') + '</strong> at these settings.';

  const svg = document.getElementById('simChart');
  let html = '<text x="16" y="24" fill="#94a3b8" font-size="11" font-weight="700">FUNDS REMAINING AT RESPONSE (% OF MODELED TVL)</text>';
  rows.forEach((r, i) => {
    const y = 44 + i * 48;
    const w = Math.round((r.savedPct / 100) * 315);
    html += '<text x="16" y="' + (y + 12) + '" fill="#e2e8f0" font-size="12" font-weight="600">' + r.name + '</text>';
    html += '<rect x="16" y="' + (y + 20) + '" width="315" height="16" rx="5" fill="#1b283f" />';
    html += '<rect x="16" y="' + (y + 20) + '" width="' + w + '" height="16" rx="5" fill="' + r.color + '" />';
    const savedLabel = r.saved >= 1e6 ? (r.saved / 1e6).toFixed(2) + 'M' : Math.round(r.saved / 1e3) + 'K';
    html += '<text x="342" y="' + (y + 32) + '" fill="' + r.color + '" font-size="12" font-weight="800">' + r.savedPct + '% ($' + savedLabel + ')</text>';
  });
  svg.innerHTML = html;
}
document.getElementById('tvlRange').addEventListener('input', updateSimulator);
document.getElementById('drainRange').addEventListener('input', updateSimulator);
updateSimulator();

document.querySelectorAll('.chip[data-addr]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById('chain').value = btn.getAttribute('data-chain');
    document.getElementById('addr').value = btn.getAttribute('data-addr');
    document.getElementById('scanBtn').click();
  });
});

document.getElementById('scanBtn').addEventListener('click', async () => {
  resetInspection();
  const request = scanRequest;
  const chain = chainSelect.value;
  const address = addressInput.value.trim();
  out.textContent = 'Querying live JSON-RPC EIP-1967 / Beacon / OZ Legacy storage slots...';
  try {
    const r = await fetch('/api/inspect?chain=' + encodeURIComponent(chain) + '&address=' + encodeURIComponent(address));
    const j = await readApiJson(r);
    if (request !== scanRequest) return;
    lastInspect = j;
    updateEnrollment();
    out.textContent = JSON.stringify(j, null, 2);
  } catch (e) {
    if (request === scanRequest) out.textContent = 'Inspection error: ' + e.message;
  }
});

document.getElementById('verifyProofsBtn').addEventListener('click', async ({ currentTarget: button }) => {
  const status = document.getElementById('proofVerifySummary');
  const details = document.getElementById('proofVerifyDetails');
  const pre = document.getElementById('proofVerifyOut');
  button.disabled = true;
  details.hidden = true;
  details.open = false;
  status.className = 'badge warn proof-summary';
  status.textContent = 'Checking receipts on Base Sepolia, Reactive Lasna and Ethereum Sepolia…';
  try {
    const data = await readApiJson(await fetch('/api/verify-proofs'));
    const networks = new Set(data.receipts.filter((receipt) => receipt.confirmed).map((receipt) => receipt.network)).size;
    status.className = 'badge proof-summary ' + (data.allConfirmed ? 'ok' : 'warn');
    status.textContent = data.confirmedCount + '/' + data.totalChecked + ' CONFIRMED · ' + networks + ' networks';
    pre.textContent = JSON.stringify(data, null, 2);
    details.hidden = false;
  } catch (e) {
    status.textContent = 'Verification error: ' + e.message;
  } finally {
    button.disabled = false;
  }
});

async function loadEvmIncidents() {
  const tb = document.getElementById('evmIncidentsBody');
  tb.innerHTML = '<tr><td colspan="6" style="color:#94a3b8">Reading incident storage from the Base, Ethereum Cross-Chain, and Dynamic Vault Shields…</td></tr>';
  try {
    const response = await fetch('/api/incidents');
    const d = await response.json();
    if (!response.ok) throw new Error(d.error || 'Incident request failed');
    tb.innerHTML = d.incidents.map((inc) =>
      '<tr>' +
        '<td><span class="badge ' + (inc.network.includes('11155111') ? 'ok' : 'warn') + '">' + inc.network + '</span></td>' +
        '<td><strong>' + inc.threatLabel + '</strong></td>' +
        '<td><span class="badge crit">' + inc.threatScore + '/100</span></td>' +
        '<td>' + (inc.originToCallbackSeconds == null ? '' :
          '<strong style="color:#00f5d4">' + inc.originToCallbackSeconds + 's</strong> <span class="sub">' + inc.originToCallbackBasis + '</span><br>') +
          '<strong style="color:#00f5d4">' + inc.endToEndSeconds + 's</strong> <span class="sub">' + inc.latencyBasis + '</span></td>' +
        '<td><code>' + inc.evacuatedWei + ' wei</code></td>' +
        '<td><code>' + inc.incidentId.slice(0, 14) + '…</code> · <code>' + inc.evidenceHash.slice(0, 12) + '…</code></td>' +
      '</tr>'
    ).join('');
    for (const [shieldLabel, error] of [
      ['Ethereum Sepolia Cross-Chain Shield', d.ethereumSepoliaError],
      ['Ethereum Sepolia Dynamic Vault Shield', d.ethereumSepoliaDynamicError],
    ]) {
      if (!error) continue;
      const status = tb.insertRow().insertCell();
      status.colSpan = 6;
      status.textContent = shieldLabel + ' incident RPC error: ' + error;
    }
  } catch (e) {
    tb.innerHTML = '<tr><td colspan="6"></td></tr>';
    tb.querySelector('td').textContent = 'RPC Error: ' + String(e);
  }
}
document.getElementById('reloadIncidentsBtn').addEventListener('click', loadEvmIncidents);
loadEvmIncidents();

async function loadMainnetRadar() {
  const tb = document.getElementById('mainnetRadarBody');
  const status = document.getElementById('mainnetRadarSummary');
  const button = document.getElementById('reloadRadarBtn');
  button.disabled = true;
  status.className = 'badge warn proof-summary';
  status.textContent = 'Checking Base Mainnet proxy slots…';
  try {
    const response = await fetch('/api/mainnet-radar', { cache: 'no-store' });
    const d = await readApiJson(response);
    const total = d.protocols.length;
    const verified = d.protocols.filter((p) => !p.rpcError && p.upgradeable !== null).length;
    const cache = response.headers.get('X-Radar-Cache');
    status.className = 'badge proof-summary ' + (verified === total && total > 0 ? 'ok' : 'warn');
    status.textContent = verified + '/' + total + ' verified · ' + d.upgradeableCount + '/' + total +
      ' upgradeable · X-Radar-Cache ' + (cache ?? 'unavailable');
    tb.innerHTML = d.protocols.map((p) =>
      '<tr>' +
        '<td><strong>' + p.name + '</strong> <span class="sub">(' + p.category + ')</span></td>' +
        '<td><span class="badge ' + (p.upgradeable === false ? 'ok' : 'warn') + '">' + p.proxyStandard + '</span></td>' +
        '<td><code>' + (p.implementation ? p.implementation.slice(0, 10) + '…' + p.implementation.slice(-6) : '—') + '</code></td>' +
        '<td><span class="badge ' + (p.takeoverRiskScore === null ? 'warn' : p.takeoverRiskScore >= 70 ? 'crit' : 'ok') + '">' + (p.takeoverRiskScore === null ? '—' : p.takeoverRiskScore + '/100') + '</span></td>' +
        '<td style="font-size:12px;color:#cbd5e1">' + (p.recommendedShield ?? 'RPC verification unavailable') + '</td>' +
        '<td>' + (p.upgradeable === null ? '—' : '<button class="chip" data-radar-address="' + p.address + '">Generate Policy</button>') + '</td>' +
      '</tr>'
    ).join('');
  } catch (e) {
    status.textContent = 'Radar RPC error: ' + e.message;
    tb.replaceChildren();
  } finally {
    button.disabled = false;
  }
}
document.getElementById('mainnetRadarBody').addEventListener('click', (event) => {
  const button = event.target.closest('button[data-radar-address]');
  if (!button) return;
  chainSelect.value = 'base';
  addressInput.value = button.dataset.radarAddress;
  document.getElementById('scanBtn').click();
  out.scrollIntoView({ behavior: 'smooth', block: 'center' });
});
document.getElementById('reloadRadarBtn').addEventListener('click', loadMainnetRadar);
loadMainnetRadar();

async function connectWallet() {
  if (!window.ethereum) throw new Error('MetaMask / EIP-1193 wallet not detected.');
  const [account] = await window.ethereum.request({ method: 'eth_requestAccounts' });
  if (!account) throw new Error('Wallet did not provide an account.');
  document.getElementById('walletBtn').textContent = 'Connected: ' + account.slice(0, 6) + '…' + account.slice(-4);
  return account;
}
document.getElementById('walletBtn').addEventListener('click', () => connectWallet().catch((e) => alert(String(e.message || e))));
enrollBtn.addEventListener('click', async () => {
  const network = ENROLLMENT_NETWORKS[chainSelect.value];
  const policy = lastInspect?.recommendedPolicy;
  if (enrolling || !network || !policy?.enrollVaultCalldata || policy.registryAddress !== network.registry) return;
  const request = scanRequest;
  enrolling = true;
  updateEnrollment();
  try {
    const from = await connectWallet();
    await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: network.chainId }] });
    const chainId = await window.ethereum.request({ method: 'eth_chainId' });
    if (chainId !== network.chainId) throw new Error('Switch your wallet to ' + network.label + ' to enroll.');
    if (request !== scanRequest) throw new Error('Inspection changed. Use the current scan to enroll.');
    const txHash = await window.ethereum.request({
      method: 'eth_sendTransaction',
      params: [{ from, to: network.registry, data: policy.enrollVaultCalldata }],
    });
    out.textContent = 'Enrollment transaction broadcast on ' + network.label + '.\\nTX: ' + network.explorer + txHash;
  } catch (e) {
    out.textContent = 'Enrollment failed: ' + e.message;
  } finally {
    enrolling = false;
    updateEnrollment();
  }
});
</script>
</body>
</html>`;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json; charset=utf-8' };

    if (url.pathname === '/api/status') {
      const { status } = await getNetworkTelemetry();
      return new Response(JSON.stringify(status, null, 2), { headers: cors });
    }
    if (url.pathname === '/api/incidents') {
      try {
        return new Response(JSON.stringify(await readOnChainIncidents(), null, 2), { headers: cors });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: cors });
      }
    }
    if (url.pathname === '/api/verify-proofs') {
      try {
        return new Response(JSON.stringify(await verifyAllLiveProofs(), null, 2), { headers: cors });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: cors });
      }
    }
    if (url.pathname === '/api/mainnet-radar') {
      try {
        const cache = caches.default;
        const cacheKey = request.method === 'GET' ? url.origin + url.pathname : null;
        if (cacheKey) {
          const cached = await cache.match(cacheKey);
          if (cached) {
            const response = new Response(cached.body, cached);
            response.headers.set('X-Radar-Cache', 'HIT');
            return response;
          }
        }

        const radar = await scanBaseMainnetRadar(env.BASE_MAINNET_RPC);
        const complete = radar.protocols.length === BASE_MAINNET_DEFI_TARGETS.length &&
          radar.protocols.every((protocol) => !('rpcError' in protocol));
        const cacheable = cacheKey !== null && complete;
        const response = new Response(JSON.stringify(radar, null, 2), {
          headers: {
            ...cors,
            'Cache-Control': cacheable ? `public, max-age=${RADAR_CACHE_SECONDS}` : 'no-store',
            'X-Radar-Cache': cacheable ? 'MISS' : 'BYPASS',
          },
        });
        if (cacheKey && complete) ctx.waitUntil(cache.put(cacheKey, response.clone()));
        return response;
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), {
          status: 500,
          headers: { ...cors, 'Cache-Control': 'no-store' },
        });
      }
    }
    if (url.pathname === '/api/inspect') {
      const chain = url.searchParams.get('chain') || 'base';
      const address = url.searchParams.get('address') || '';
      try {
        return new Response(JSON.stringify(await inspectProxy(chain, address), null, 2), { headers: cors });
      } catch (err) {
        return new Response(JSON.stringify({ error: String(err) }), { status: 500, headers: cors });
      }
    }
    const telemetry = await getNetworkTelemetry();
    return new Response(renderHtml(telemetry), {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  },
};
