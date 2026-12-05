import {
  buildVaultEnrollment,
  decodeAddressWord,
  isStorageWord,
  isValidSafeHarbor,
  parseRadarTarget,
  rpcBatch,
  slotToAddress,
  type RpcCall,
} from './logic.mts';
import { LIVE_PROOF } from './proof.ts';

export const BASE_EXPLORER = 'https://base-sepolia.blockscout.com';
export const ETH_EXPLORER = 'https://eth-sepolia.blockscout.com';
export const LASNA_EXPLORER = 'https://lasna.reactscan.net';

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
export const RADAR_CACHE_SECONDS = 60;
const RADAR_RPC_TIMEOUT_MS = 1400;
const RADAR_SCAN_TIMEOUT_MS = 3800;

const ETH_SEPOLIA_RPCS = [
  'https://sepolia.gateway.tenderly.co',
  'https://ethereum-sepolia.publicnode.com',
  'https://ethereum-sepolia-rpc.publicnode.com',
];
const ETH_MAINNET_RPCS = [
  'https://ethereum-rpc.polkachu.com',
  'https://eth-mainnet.public.blastapi.io',
  'https://rpc.mevblocker.io',
  'https://ethereum-rpc.publicnode.com',
];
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
const SEL_COMPTROLLER_IMPL = '0xbb82aa5e';
const SEL_LAST_THREAT_TIMESTAMP = '0x583ee5e0';
const SEL_SENTINEL_SHIELD = '0xf5bb0046';
const SEL_SENTINEL_SAFE_HARBOR = '0xd210f65d';
const SEL_OWNER = '0x8da5cb5b';
const SEL_POLICIES = '0x20e98698';
const ADAPTER_EXAMPLE = 'examples/ERC4626FlashSentinelVault.sol';

export const ENROLLMENT_NETWORKS = {
  'base-sepolia': {
    chainId: '0x14a34',
    label: 'Base Sepolia',
    registry: LIVE_PROOF.contracts.FlashSentinelRegistry,
    shield: LIVE_PROOF.contracts.FlashSentinelShield,
    legacyVault: LIVE_PROOF.contracts.MonitoredDeFiVault,
    rpcUrl: 'https://sepolia.base.org',
    explorer: `${BASE_EXPLORER}/tx/`,
  },
  'eth-sepolia': {
    chainId: '0xaa36a7',
    label: 'Ethereum Sepolia',
    registry: LIVE_PROOF.crossChainProof.contracts.EthSepoliaRegistry,
    shield: LIVE_PROOF.dynamicSubscribeProof.contracts.EthSepoliaDynamicShield,
    legacyVault: LIVE_PROOF.dynamicSubscribeProof.contracts.EthSepoliaVault2,
    rpcUrl: 'https://sepolia.gateway.tenderly.co',
    explorer: `${ETH_EXPLORER}/tx/`,
  },
} as const;

export const BASE_MAINNET_DEFI_TARGETS = [
  { name: 'Circle USDC', category: 'Stablecoin', address: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' },
  { name: 'Coinbase cbBTC', category: 'BTC Bridge', address: '0xcbB7C0000aB88B473b1f5aFd9ef808440eed33Bf' },
  { name: 'Aave v3 Pool', category: 'Lending', address: '0xA238Dd80C259a72e81d7e4664a9801593F98d1c5' },
  { name: 'Compound v3 cUSDCv3', category: 'Lending', address: '0xb125E6687d4313864e53df431d5425969c15Eb2F' },
  { name: 'Coinbase cbETH', category: 'LST', address: '0x2Ae3F1Ec7F1F5012CFEab0185bfc7aa3cf0DEc22' },
  { name: 'Lido wstETH', category: 'LST', address: '0xc1CBa3fCea344f92D9239c08C0568f6F2F0ee452' },
  { name: 'Moonwell Comptroller', category: 'Lending', address: '0xfBb21d0380beE3312B33c4353c8936a0F13EF26C' },
  { name: 'Morpho Blue', category: 'Immutable Credit', address: '0xBBBBBbbBBb9cC5e90e3b3Af64bdAF62C37EEFFCb' },
];

async function rpcSingle(urlOrList: string | string[], method: string, params: unknown[] = []): Promise<unknown> {
  const [result] = await rpcBatch(urlOrList, [{ method, params }], 6000);
  return result;
}

function hexToDec(hex: unknown): number | null {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x')) return null;
  const value = Number(hex);
  return /^0x[0-9a-f]+$/i.test(hex) && Number.isSafeInteger(value) ? value : null;
}

function hexToWeiString(hex: unknown): string | null {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('0x')) return null;
  try {
    return BigInt(hex).toString();
  } catch {
    return null;
  }
}

function chainRpc(chain: string, configuredBaseRpc?: string) {
  switch (chain) {
    case 'base-sepolia':
      return { rpc: BASE_SEPOLIA_RPCS, chainId: 84532, label: 'Base Sepolia', blockTimeMs: 200 };
    case 'eth-sepolia':
      return { rpc: ETH_SEPOLIA_RPCS, chainId: 11155111, label: 'Ethereum Sepolia', blockTimeMs: 12000 };
    case 'ethereum':
      return { rpc: ETH_MAINNET_RPCS, chainId: 1, label: 'Ethereum Mainnet', blockTimeMs: 12000 };
    case 'base': {
      const preferred = configuredBaseRpc?.trim();
      const rpc = preferred ? [preferred, ...BASE_RADAR_RPCS.filter((url) => url !== preferred)] : BASE_RADAR_RPCS;
      return { rpc, chainId: 8453, label: 'Base Mainnet', blockTimeMs: 200 };
    }
    default:
      return null;
  }
}

function viewCall(to: string, data: string, allowCallRevert = false): RpcCall {
  return { method: 'eth_call', params: [{ to, data }, 'latest'], allowCallRevert };
}

function classifyAdmin(code: unknown): string {
  if (code === '0x') return 'EOA_SINGLE_KEY (HIGH RISK)';
  return typeof code === 'string' && /^0x(?:[0-9a-f]{2})+$/i.test(code)
    ? 'CONTRACT_MULTISIG (GUARDED)' : 'UNKNOWN/ZERO';
}

function enrollmentNetwork(chain: string) {
  return Object.hasOwn(ENROLLMENT_NETWORKS, chain)
    ? ENROLLMENT_NETWORKS[chain as keyof typeof ENROLLMENT_NETWORKS]
    : null;
}

export async function inspectProxy(chain: string, address: string, safeHarborInput?: string | null, configuredBaseRpc?: string) {
  const meta = chainRpc(chain, configuredBaseRpc);
  if (!meta) return { error: 'Invalid chain (expected base, base-sepolia, ethereum, or eth-sepolia)' };
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
    return { error: 'Invalid EVM address format (expected 0x + 40 hex chars)' };
  }
  const trimmedSafeHarbor = safeHarborInput?.trim() || '';
  if (trimmedSafeHarbor && !isValidSafeHarbor(trimmedSafeHarbor)) {
    return { error: 'Invalid SafeHarbor address (expected nonzero 0x + 40 hex chars)' };
  }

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
  const eip1967Impl = slotToAddress(impl1967);
  const legacyImpl = slotToAddress(implOz);
  const beacon = slotToAddress(beacon1967);
  const proxyAdmin = slotToAddress(admin1967) || slotToAddress(adminOz);
  const hasProxySlot = Boolean(eip1967Impl || legacyImpl || beacon);
  const enrollment = isContract ? enrollmentNetwork(chain) : null;

  const guardCalls = [SEL_LAST_THREAT_TIMESTAMP, SEL_VAULT_FROZEN, SEL_SENTINEL_SHIELD, SEL_SENTINEL_SAFE_HARBOR, SEL_OWNER];
  const details = isContract ? await rpcBatch(meta.rpc, [
    ...guardCalls.map((selector) => viewCall(address, selector, true)),
    ...(proxyAdmin ? [{ method: 'eth_getCode', params: [proxyAdmin, 'latest'] }] : []),
    ...(!hasProxySlot ? [viewCall(address, SEL_COMPTROLLER_IMPL, true)] : []),
    ...(enrollment ? [viewCall(enrollment.registry, SEL_POLICIES + address.slice(2).padStart(64, '0'))] : []),
  ]) : [];
  const [timestampWord, frozenWord, shieldWord, harborWord, ownerWord] = details;
  const comptroller = isContract && !hasProxySlot
    ? decodeAddressWord(details[guardCalls.length + Number(Boolean(proxyAdmin))])
    : null;
  const implementation = eip1967Impl || legacyImpl || comptroller;
  const proxyStandard = eip1967Impl ? 'EIP-1967 Implementation Slot'
    : beacon ? 'EIP-1967 Beacon Slot'
    : legacyImpl ? 'OZ Legacy Proxy Slot'
    : comptroller ? 'Compound Comptroller Implementation'
    : 'No Known Proxy Slots';
  const upgradeable = Boolean(implementation || beacon);

  let adminType = 'None';
  const adminCode = proxyAdmin && isContract ? details[guardCalls.length] : undefined;
  if (proxyAdmin && isContract) {
    if (typeof adminCode !== 'string' || !/^0x(?:[0-9a-f]{2})*$/i.test(adminCode)) {
      throw new Error('Invalid RPC response for proxy admin code');
    }
    adminType = adminCode !== '0x' ? 'Smart Contract (ProxyAdmin / Multisig)' : 'EOA (Single Key)';
  }
  const slotSummary = !isContract ? 'EOA / No Contract Bytecode'
    : comptroller ? 'Comptroller implementation getter resolved'
    : upgradeable && adminType === 'EOA (Single Key)' ? 'Proxy Slot Populated (EOA Admin)'
    : upgradeable ? 'Proxy Slot Populated' : 'No Proxy Slot Detected';

  const shield = decodeAddressWord(shieldWord);
  const configuredHarbor = decodeAddressWord(harborWord);
  const timestamp = isStorageWord(timestampWord) && BigInt(timestampWord) <= 0xffffffffffffffffn
    ? BigInt(timestampWord).toString() : null;
  const frozen = isStorageWord(frozenWord) && BigInt(frozenWord) <= 1n ? BigInt(frozenWord) === 1n : null;
  const legacyVault = enrollment?.legacyVault.toLowerCase() === address.toLowerCase();
  const compatible = timestamp !== null && frozen !== null && shield !== null &&
    Boolean(configuredHarbor || legacyVault) && (!enrollment || shield === enrollment.shield.toLowerCase());

  let owner = compatible ? decodeAddressWord(ownerWord) : null;
  // Preserve the current policy on re-enrollment. A newly detected implementation needs
  // operator review before it is safe to authorize, even if the slot is already populated.
  let allowlistedImpl = '0x0000000000000000000000000000000000000000';
  let recommendedMaxDrainBps = upgradeable ? 2000 : 2500;
  if (enrollment && compatible) {
    const policy = details.at(-1);
    if (typeof policy !== 'string' || !/^0x[0-9a-f]{448}$/i.test(policy)) {
      throw new Error('Invalid RPC response for Registry policy');
    }
    const policyWord = (index: number) => '0x' + policy.slice(2 + index * 64, 2 + (index + 1) * 64);
    const policyOwner = decodeAddressWord(policyWord(1));
    if (policyOwner) {
      owner = policyOwner;
      allowlistedImpl = decodeAddressWord(policyWord(3)) ?? allowlistedImpl;
      const threshold = hexToDec(policyWord(4));
      if (threshold === null || threshold < 500 || threshold > 10_000) {
        throw new Error('Invalid Registry drain threshold');
      }
      recommendedMaxDrainBps = threshold;
    }
  }
  const safeHarbor = enrollment && trimmedSafeHarbor ? trimmedSafeHarbor : null;
  const harborMatches = !configuredHarbor || configuredHarbor === safeHarbor?.toLowerCase();
  const enrollmentTools = enrollment && compatible && owner && safeHarbor && harborMatches
    ? buildVaultEnrollment({
        chainId: meta.chainId, registry: enrollment.registry, rpcUrl: enrollment.rpcUrl,
        owner, vault: address, safeHarbor, allowlistedImpl, maxDrainBps: recommendedMaxDrainBps,
      })
    : null;

  return {
    chain: meta.label,
    chainId: meta.chainId,
    blockTimeMs: meta.blockTimeMs,
    address,
    isContract,
    bytecodeBytes: isContract ? (code.length - 2) / 2 : 0,
    upgradeable,
    proxyStandard,
    slotSummary,
    slotCheckNote: 'Proxy slots and the Comptroller getter identify implementation signals. Guard getters check Shield assignment. Admin risk uses bytecode. Signer policies and multisig thresholds require separate verification.',
    implementation,
    beacon,
    proxyAdmin,
    adminType,
    adminRisk: classifyAdmin(adminCode),
    compatibility: compatible ? 'COMPATIBLE_VAULT' : 'REQUIRES_ADAPTER',
    adapterExample: compatible ? null : ADAPTER_EXAMPLE,
    guard: { shield, expectedShield: enrollment?.shield ?? null, configuredHarbor, lastThreatEventTimestamp: timestamp, frozen },
    castCommand: enrollmentTools?.castCommand ?? null,
    safeTxBuilderJson: enrollmentTools?.safeTxBuilderJson ?? null,
    recommendedPolicy: {
      registryAddress: enrollment?.registry ?? null,
      safeHarbor,
      allowlistedImpl,
      maxDrainBps: recommendedMaxDrainBps,
      requiredSender: owner,
      enrollVaultCalldata: enrollmentTools?.enrollVaultCalldata ?? null,
    },
    recommendedAction: !compatible
      ? `Use ${ADAPTER_EXAMPLE} or configure a guard for the selected Shield before enrolling.`
      : !enrollment ? 'Live enrollment is available on Base Sepolia and Ethereum Sepolia.'
      : !owner ? 'Use the vault contract to enroll, or expose its consenting owner through owner().'
      : !safeHarbor ? 'Supply the SafeHarbor address to generate enrollment calldata.'
      : !harborMatches ? 'The supplied SafeHarbor must match the vault’s configured SafeHarbor.'
      : `Use the consenting owner ${owner} on ${enrollment.label} to submit enrollVault().`,
  };
}

export async function scanBaseMainnetRadar(configuredRpc?: string) {
  const slots = [EIP1967_IMPL_SLOT, EIP1967_ADMIN_SLOT, OZ_LEGACY_IMPL_SLOT, OZ_LEGACY_ADMIN_SLOT];
  const preferredRpc = configuredRpc?.trim();
  const publicRpcs = BASE_RADAR_RPCS.filter((rpc) => rpc !== preferredRpc);
  const offset = Math.floor(Math.random() * publicRpcs.length);
  const deadline = Date.now() + RADAR_SCAN_TIMEOUT_MS;
  const rateLimited = new Set<string>();
  let rpcRequestsRemaining = 48;

  const protocols = await Promise.all(BASE_MAINNET_DEFI_TARGETS.map(async (target, index) => {
    const calls: RpcCall[] = [
      { method: 'eth_getCode', params: [target.address, 'latest'] },
      ...slots.map((slot) => ({ method: 'eth_getStorageAt', params: [target.address, slot, 'latest'] })),
      viewCall(target.address, SEL_COMPTROLLER_IMPL, true),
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
        const protocol = parseRadarTarget(target, results.slice(0, -1), results.at(-1));
        const adminTimeout = Math.min(RADAR_RPC_TIMEOUT_MS, deadline - Date.now());
        if (!protocol.proxyAdmin || !rpcRequestsRemaining || adminTimeout <= 0) return { ...protocol, adminRisk: classifyAdmin(undefined) };
        rpcRequestsRemaining -= 1;
        try {
          const [code] = await rpcBatch(rpc, [{ method: 'eth_getCode', params: [protocol.proxyAdmin, 'latest'] }], adminTimeout);
          return { ...protocol, adminRisk: classifyAdmin(code) };
        } catch (error) {
          return { ...protocol, adminRisk: classifyAdmin(undefined), adminRiskError: String(error) };
        }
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
      adminRisk: classifyAdmin(undefined),
      slotStatus: 'Unverified',
      recommendedShield: null,
      rpcError,
    };
  }));

  return {
    network: 'Base Mainnet (8453)',
    rpcBatchSize: 2 + slots.length,
    upgradeableCount: protocols.filter((p) => p.upgradeable).length,
    checkedAt: new Date().toISOString(),
    protocols,
  };
}

export async function getNetworkTelemetry() {
  const c = LIVE_PROOF.contracts;
  const xc = LIVE_PROOF.crossChainProof?.contracts;
  const dynamicShield = LIVE_PROOF.dynamicSubscribeProof?.contracts?.EthSepoliaDynamicShield;

  const ethCalls: RpcCall[] = [{ method: 'eth_blockNumber', params: [] }];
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
      ? rpcSingle(ETH_SEPOLIA_RPCS, 'eth_call', [{ to: dynamicShield, data: SEL_INCIDENT_COUNT }, 'latest'])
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
    version: '1.0.0',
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

export async function readOnChainIncidents() {
  const typeNames: Record<number, string> = {
    1: 'EIP-1967 Upgrade Signal',
    2: 'ProxyAdmin Change Signal',
    3: 'Rapid Drain Signal',
  };
  const decodeList = (arr: unknown[], network: string) =>
    arr.map((h, idx) => {
      if (typeof h !== 'string' || h.length < 2 + 11 * 64 || !/^0x[0-9a-f]+$/i.test(h)) {
        throw new Error(`${network} incident ${idx} unavailable`);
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
          ? 'Lasna -> Callback (on-chain Shield record)'
          : 'Origin -> Callback (block delta)',
        evacuatedWei: BigInt('0x' + w(9)).toString(),
        evidenceHash: '0x' + w(10),
      };
    });

  const readShield = async (address: string | undefined, rpcs: string[], network: string, maxRows: number) => {
    if (!address) throw new Error(`${network} shield address unavailable`);
    const countHex = await rpcSingle(rpcs, 'eth_call', [{ to: address, data: SEL_INCIDENT_COUNT }, 'latest']);
    const count = hexToDec(countHex);
    if (count === null) throw new Error(`${network} incident count unavailable`);
    const calls: RpcCall[] = Array.from({ length: Math.min(maxRows, count) }, (_, i) => ({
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
  const baseIncidents = base.value.map((incident) =>
    crossChainProof && incident.incidentId === crossChainProof.incidentId && incident.evacuatedWei === '0'
      ? {
          ...incident,
          note: 'Cross-chain Base origin trigger also matched Base L2 sentinel (vault already swept)',
        }
      : incident
  );
  const crossIncidents = ethCross.status === 'fulfilled'
    ? ethCross.value.map((incident) =>
        crossChainProof && incident.incidentId === crossChainProof.incidentId &&
        incident.callbackTimestamp === crossChainProof.callbackTimestamp &&
        incident.originTimestamp === 0
          ? {
              ...incident,
              originToCallbackSeconds: incident.callbackTimestamp - crossChainProof.originTimestamp,
              originToCallbackBasis: 'Origin -> Callback (proof receipt block timestamps)',
            }
          : incident
      )
    : [];
  const dynamicIncidents = ethDynamic.status === 'fulfilled' ? ethDynamic.value : [];
  const incidents = [...crossIncidents, ...dynamicIncidents, ...baseIncidents];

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

const EXPECTED_PROOF_HOPS = new Set([
  'benign-allowlisted-upgrade:origin:base',
  'benign-allowlisted-upgrade:reactive:lasna',
  ...['malicious-proxy-upgrade', 'rogue-admin-takeover', 'rapid-liquidity-drain'].flatMap((id) =>
    [`${id}:origin:base`, `${id}:reactive:lasna`, `${id}:callback:base`]),
  'cross-chain-base-to-sepolia:origin:base',
  'cross-chain-base-to-sepolia:reactive:lasna',
  'cross-chain-base-to-sepolia:callback:eth',
  ...['enroll-vault2:eth', 'auto-subscribe:lasna', 'origin-attack:eth', 'reactive-detect:lasna', 'evacuation-callback:eth']
    .map((hop) => `dynamic-runtime-subscribe-vault2:${hop}`),
]);

export async function verifyAllLiveProofs(proof: typeof LIVE_PROOF = LIVE_PROOF) {
  const baseCalls: RpcCall[] = [];
  const lasnaCalls: RpcCall[] = [];
  const ethCalls: RpcCall[] = [];
  const mapping: Array<{ scenarioId: string; hop: string; chain: 'base' | 'lasna' | 'eth'; hash: string; idx: number }> = [];

  for (const s of proof.scenarios) {
    if (s.originTxHash) {
      mapping.push({ scenarioId: s.id, hop: 'origin', chain: 'base', hash: s.originTxHash, idx: baseCalls.length });
      baseCalls.push({ method: 'eth_getTransactionReceipt', params: [s.originTxHash] });
    }
    if (s.reactiveTxHash) {
      mapping.push({ scenarioId: s.id, hop: 'reactive', chain: 'lasna', hash: s.reactiveTxHash, idx: lasnaCalls.length });
      lasnaCalls.push({ method: 'eth_getTransactionReceipt', params: [s.reactiveTxHash] });
    }
    if ('callbackTxHash' in s && s.callbackTxHash) {
      mapping.push({ scenarioId: s.id, hop: 'callback', chain: 'base', hash: s.callbackTxHash, idx: baseCalls.length });
      baseCalls.push({ method: 'eth_getTransactionReceipt', params: [s.callbackTxHash] });
    }
  }

  const xc = proof.crossChainProof?.execution;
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

  const dt = proof.dynamicSubscribeProof?.transactions;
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

  const validHops = new Set(mapping.filter(({ hash }) => isStorageWord(hash))
    .map(({ scenarioId, hop, chain }) => `${scenarioId}:${hop}:${chain}`));
  const missingHops = [...EXPECTED_PROOF_HOPS].filter((hop) => !validHops.has(hop));
  const uniqueReceipts = new Set(mapping.map(({ chain, hash }) => `${chain}:${String(hash).toLowerCase()}`));
  if (missingHops.length || mapping.length !== EXPECTED_PROOF_HOPS.size || uniqueReceipts.size !== EXPECTED_PROOF_HOPS.size) {
    return {
      allConfirmed: false,
      confirmedCount: 0,
      totalChecked: 0,
      expectedCount: EXPECTED_PROOF_HOPS.size,
      missingHops,
      checkedAt: new Date().toISOString(),
      receipts: [],
    };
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
    allConfirmed: confirmedCount === EXPECTED_PROOF_HOPS.size,
    confirmedCount,
    totalChecked: verified.length,
    checkedAt: new Date().toISOString(),
    receipts: verified,
  };
}
