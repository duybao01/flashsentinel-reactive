const ENROLL_VAULT_SELECTOR = '0x29175a40'; // enrollVault(address,address,address,uint16)
const ADDRESS_PATTERN = /^0x[0-9a-f]{40}$/i;
const ZERO_ADDRESS_PATTERN = /^0x0{40}$/i;

export interface RpcCall {
  method: string;
  params: unknown[];
}

export interface RadarTarget {
  name: string;
  category: string;
  address: string;
}

export async function rpcBatch(
  urlOrList: string | string[],
  calls: RpcCall[],
  timeoutMs = 7000,
): Promise<unknown[]> {
  if (calls.length === 0) return [];
  const urls = Array.isArray(urlOrList) ? urlOrList : [urlOrList];
  const payload = calls.map(({ method, params }, i) => ({ jsonrpc: '2.0', id: i + 1, method, params }));
  let lastError: unknown = new Error('All RPC batch endpoints failed');
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`RPC batch HTTP ${response.status}`);
      }
      const batch: unknown = await response.json();
      if (!Array.isArray(batch)) throw new Error('Invalid batch response');
      if (batch.length !== payload.length) throw new Error('Incomplete batch response');

      const results = new Map<number, unknown>();
      for (const item of batch as unknown[]) {
        if (typeof item !== 'object' || item === null || !('jsonrpc' in item) || item.jsonrpc !== '2.0' ||
            !('id' in item) || typeof item.id !== 'number' || !Number.isInteger(item.id) ||
            item.id < 1 || item.id > payload.length || results.has(item.id)) {
          throw new Error('Invalid batch response item or ID');
        }
        if ('error' in item) {
          const error = item.error;
          const message = typeof error === 'object' && error !== null && 'message' in error &&
            typeof error.message === 'string' ? error.message : 'RPC batch item failed';
          throw new Error(message);
        }
        if (!('result' in item)) throw new Error('Missing batch result');
        results.set(item.id, item.result);
      }
      return payload.map(({ id }) => results.get(id));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export function isStorageWord(value: unknown): value is string {
  return typeof value === 'string' && /^0x[0-9a-f]{64}$/i.test(value);
}

export function slotToAddress(slot: unknown): string | null {
  if (!isStorageWord(slot)) return null;
  const address = '0x' + slot.slice(-40);
  return ZERO_ADDRESS_PATTERN.test(address) ? null : address;
}

export function isValidSafeHarbor(value: unknown): value is string {
  return typeof value === 'string' && ADDRESS_PATTERN.test(value) && !ZERO_ADDRESS_PATTERN.test(value);
}

export function encodeEnrollVaultCalldata(
  vault: string,
  safeHarbor: string,
  allowlistedImpl: string,
  maxDrainBps: number,
): string {
  const addresses = [vault, safeHarbor, allowlistedImpl];
  if (!addresses.every((address) => typeof address === 'string' && ADDRESS_PATTERN.test(address))) {
    throw new TypeError('Invalid enrollVault address');
  }
  if (!isValidSafeHarbor(safeHarbor)) {
    throw new TypeError('SafeHarbor address must be nonzero');
  }
  if (!Number.isInteger(maxDrainBps) || maxDrainBps < 0 || maxDrainBps > 0xffff) {
    throw new RangeError('maxDrainBps must be a uint16');
  }
  const addressWords = addresses.map((address) => address.slice(2).toLowerCase().padStart(64, '0')).join('');
  return ENROLL_VAULT_SELECTOR + addressWords + maxDrainBps.toString(16).padStart(64, '0');
}

export function parseRadarTarget(target: RadarTarget, results: readonly unknown[]) {
  const [code, impl1967, admin1967, implOz, adminOz] = results;
  if (results.length !== 5 || typeof code !== 'string' || !/^0x(?:[0-9a-f]{2})+$/i.test(code) ||
      ![impl1967, admin1967, implOz, adminOz].every(isStorageWord)) {
    throw new Error('Missing contract bytecode or proxy storage');
  }
  const eip1967Implementation = slotToAddress(impl1967);
  const implementation = eip1967Implementation || slotToAddress(implOz);
  const upgradeable = Boolean(implementation);
  return {
    ...target,
    bytecodeBytes: (code.length - 2) / 2,
    upgradeable,
    proxyStandard: eip1967Implementation
      ? 'EIP-1967 Implementation Slot'
      : implementation
        ? 'OZ Legacy Proxy Slot'
        : 'No known proxy slots',
    implementation,
    proxyAdmin: slotToAddress(admin1967) || slotToAddress(adminOz),
    slotStatus: upgradeable ? 'Proxy slot populated' : 'No proxy slot',
    recommendedShield: upgradeable ? 'EIP-1967 Upgraded + AdminChanged + RapidDrain' : 'LargeDrainDetected Circuit-Breaker',
  };
}
