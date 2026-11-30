import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ethers } from 'ethers';
import { Common, Mainnet, Hardfork } from '@ethereumjs/common';
import { createVM, runTx } from '@ethereumjs/vm';
import { createLegacyTx } from '@ethereumjs/tx';
import {
  createAddressFromString,
  createZeroAddress,
  createAccount,
  bytesToHex,
  hexToBytes,
} from '@ethereumjs/util';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ARTIFACTS_DIR = path.resolve(__dirname, '..', 'artifacts');

function loadArtifact(name) {
  return JSON.parse(fs.readFileSync(path.join(ARTIFACTS_DIR, `${name}.json`), 'utf8'));
}

async function createLocalChain(initialTimestamp = 1796000000n) {
  const common = new Common({ chain: Mainnet, hardfork: Hardfork.Paris });
  const vm = await createVM({ common });
  let currentTimestamp = initialTimestamp;
  let currentBlockNumber = 100n;
  const nonces = new Map();

  async function fund(wallet, ethAmount = '100') {
    const addr = createAddressFromString(wallet.address);
    const existing = (await vm.stateManager.getAccount(addr)) || createAccount({});
    existing.balance = existing.balance + ethers.parseEther(ethAmount);
    await vm.stateManager.putAccount(addr, existing);
  }

  async function getBalance(address) {
    const acc = await vm.stateManager.getAccount(createAddressFromString(address));
    return acc ? acc.balance : 0n;
  }

  async function sendTx(wallet, { to = undefined, data = '0x', value = 0n, gasLimit = 8_000_000n }) {
    const key = wallet.address.toLowerCase();
    const nonce = nonces.get(key) ?? 0n;
    nonces.set(key, nonce + 1n);

    const tx = createLegacyTx(
      {
        nonce,
        gasPrice: 1_000_000_000n,
        gasLimit,
        to: to ? createAddressFromString(to) : undefined,
        value,
        data: hexToBytes(data),
      },
      { common }
    ).sign(hexToBytes(wallet.privateKey));

    currentBlockNumber += 1n;
    const block = {
      header: {
        number: currentBlockNumber,
        timestamp: currentTimestamp,
        coinbase: createZeroAddress(),
        difficulty: 0n,
        gasLimit: 30_000_000n,
        baseFeePerGas: 1_000_000_000n,
        prevRandao: new Uint8Array(32),
        getBlobGasPrice: () => 1n,
      },
    };

    const result = await runTx(vm, { tx, block, skipBalance: false, skipHardForkValidation: true });
    const exec = result.execResult;
    if (exec.exceptionError) {
      let reason = exec.exceptionError.error;
      if (exec.returnValue && exec.returnValue.length >= 68) {
        try {
          reason = ethers.AbiCoder.defaultAbiCoder().decode(
            ['string'],
            '0x' + Buffer.from(exec.returnValue.slice(4)).toString('hex')
          )[0];
        } catch {
          // ignore decode error
        }
      }
      const err = new Error(`EVM Revert: ${reason}`);
      err.revertReason = reason;
      throw err;
    }

    const logs = (exec.logs || []).map(([addrBytes, topicsBytes, dataBytes], idx) => ({
      address: ethers.getAddress(bytesToHex(addrBytes)),
      topics: topicsBytes.map((t) => bytesToHex(t)),
      data: bytesToHex(dataBytes),
      logIndex: idx,
      blockNumber: Number(currentBlockNumber),
      txHash: bytesToHex(tx.hash()),
    }));

    return {
      txHash: bytesToHex(tx.hash()),
      createdAddress: result.createdAddress ? ethers.getAddress(result.createdAddress.toString()) : null,
      returnData: bytesToHex(exec.returnValue),
      logs,
      gasUsed: result.totalGasSpent,
    };
  }

  async function callView(to, iface, fnName, args = []) {
    const data = iface.encodeFunctionData(fnName, args);
    const res = await vm.evm.runCall({
      to: createAddressFromString(to),
      data: hexToBytes(data),
      gasLimit: 5_000_000n,
    });
    if (res.execResult.exceptionError) {
      throw new Error(`View revert on ${fnName}: ${res.execResult.exceptionError.error}`);
    }
    const decoded = iface.decodeFunctionResult(fnName, bytesToHex(res.execResult.returnValue));
    return decoded.length === 1 ? decoded[0] : decoded;
  }

  async function getStorageAt(address, slotHex) {
    const val = await vm.stateManager.getStorage(createAddressFromString(address), hexToBytes(slotHex));
    return '0x' + Buffer.from(val).toString('hex').padStart(64, '0');
  }

  function advanceTime(seconds) {
    currentTimestamp += BigInt(seconds);
  }

  async function deploy(wallet, artifact, args = [], value = 0n) {
    const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode);
    const deployTx = await factory.getDeployTransaction(...args);
    const receipt = await sendTx(wallet, { data: deployTx.data, value });
    return {
      address: receipt.createdAddress,
      iface: new ethers.Interface(artifact.abi),
      receipt,
    };
  }

  return { vm, fund, getBalance, sendTx, callView, getStorageAt, advanceTime, deploy, getTimestamp: () => currentTimestamp };
}

function logToReactiveRecord(chainId, log) {
  return {
    chain_id: BigInt(chainId),
    _contract: log.address,
    topic_0: BigInt(log.topics[0] || '0x0'),
    topic_1: BigInt(log.topics[1] || '0x0'),
    topic_2: BigInt(log.topics[2] || '0x0'),
    topic_3: BigInt(log.topics[3] || '0x0'),
    data: log.data,
    block_number: BigInt(log.blockNumber),
    op_code: 0n,
    block_hash: 0n,
    tx_hash: BigInt(log.txHash),
    log_index: BigInt(log.logIndex),
  };
}

function injectRvmIdIntoCallbackPayload(payloadHex, rvmIdAddress) {
  // Replace first 32-byte argument (address(0)) right after 4-byte selector with deployer's RVM ID
  const selector = payloadHex.slice(0, 10);
  const paddedRvm = ethers.zeroPadValue(rvmIdAddress, 32).slice(2);
  const rest = payloadHex.slice(10 + 64);
  return selector + paddedRvm + rest;
}

test('FlashSentinel end-to-end Base Sepolia <-> Reactive Lasna loop, filtering, evacuation & security invariants', async () => {
  const BASE_SEPOLIA_ID = 84532;
  const deployer = new ethers.Wallet('0x' + '11'.repeat(32));
  const callbackProxy = new ethers.Wallet('0x' + '22'.repeat(32));
  const safeHarbor = new ethers.Wallet('0x' + '33'.repeat(32));
  const attacker = new ethers.Wallet('0x' + '44'.repeat(32));

  const implV1 = '0x0000000000000000000000000000000000001111';
  const allowlistedV2 = '0x0000000000000000000000000000000000002222';
  const rogueImpl = '0x000000000000000000000000000000000000dead';
  const initialAdmin = '0x000000000000000000000000000000000000aaaa';
  const rogueAdmin = '0x000000000000000000000000000000000000bad0';

  // Chain A: Simulated Base Sepolia (~200ms blocks)
  const baseChain = await createLocalChain(1796001000n);
  await baseChain.fund(deployer, '50');
  await baseChain.fund(callbackProxy, '10');
  await baseChain.fund(attacker, '10');

  // Chain B: Simulated Reactive Lasna ReactVM (0x...fffFfF has extcodesize == 0 => vm == true)
  const reactiveVM = await createLocalChain(1796001001n);
  await reactiveVM.fund(deployer, '50');

  const vaultArt = loadArtifact('MonitoredDeFiVault');
  const regArt = loadArtifact('FlashSentinelRegistry');
  const shieldArt = loadArtifact('FlashSentinelShield');
  const reactiveArt = loadArtifact('FlashSentinelReactive');

  // 1. Deploy Origin + Destination contracts on Base Sepolia
  const vault = await baseChain.deploy(deployer, vaultArt, [implV1, initialAdmin], ethers.parseEther('1.5'));
  const registry = await baseChain.deploy(deployer, regArt, []);
  const shield = await baseChain.deploy(
    deployer,
    shieldArt,
    [callbackProxy.address, registry.address, 5n], // 5s timestamp-based cooldown
    ethers.parseEther('0.1') // gas reserve for Reactive Callback Proxy
  );

  // Authorize shield on vault & enroll vault in registry
  await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('setSentinelShield', [shield.address]),
  });
  await baseChain.sendTx(deployer, {
    to: registry.address,
    data: registry.iface.encodeFunctionData('enrollVault', [
      vault.address,
      safeHarbor.address,
      allowlistedV2,
      2500, // 25% rapid drain threshold
    ]),
  });

  // Verify canonical EIP-1967 storage slots directly via raw storage reads
  const IMPL_SLOT = '0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
  const storedImpl = await baseChain.getStorageAt(vault.address, IMPL_SLOT);
  assert.equal(ethers.getAddress('0x' + storedImpl.slice(-40)), ethers.getAddress(implV1));

  // 2. Deploy Reactive brain inside ReactVM (vm == true because 0x...fffFfF has no code here)
  const reactive = await reactiveVM.deploy(
    deployer,
    reactiveArt,
    [
      BASE_SEPOLIA_ID,
      BASE_SEPOLIA_ID,
      registry.address,
      vault.address,
      allowlistedV2,
      2500,
      shield.address,
    ],
    ethers.parseEther('1')
  );

  // 3. SCENARIO 0 (ZERO FALSE POSITIVE): Upgrade to pre-audited allowlistedV2 -> NO Callback!
  const benignReceipt = await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('upgradeTo', [allowlistedV2]),
  });
  const benignLog = benignReceipt.logs.find(
    (l) => l.topics[0] === ethers.id('Upgraded(address)')
  );
  assert.ok(benignLog, 'Upgraded event must be emitted');

  const reactBenign = await reactiveVM.sendTx(deployer, {
    to: reactive.address,
    data: reactive.iface.encodeFunctionData('react', [logToReactiveRecord(BASE_SEPOLIA_ID, benignLog)]),
  });
  const parsedBenign = reactBenign.logs.map((l) => reactive.iface.parseLog(l));
  assert.ok(parsedBenign.some((p) => p.name === 'BenignUpgradeIgnored'), 'Allowlisted upgrade must emit BenignUpgradeIgnored');
  assert.equal(parsedBenign.some((p) => p.name === 'Callback'), false, 'Allowlisted upgrade must NOT trigger Callback');
  assert.equal(await baseChain.callView(vault.address, vault.iface, 'frozen'), false);

  // 4. SCENARIO 1 (CRITICAL PROXY UPGRADE): Malicious upgradeTo(rogueImpl) -> Reactive Callback -> Freeze + Evacuate 1.5 ETH!
  baseChain.advanceTime(1);
  const attackReceipt = await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('upgradeTo', [rogueImpl]),
  });
  const attackLog = attackReceipt.logs.find((l) => l.topics[0] === ethers.id('Upgraded(address)'));

  const reactAttack = await reactiveVM.sendTx(deployer, {
    to: reactive.address,
    data: reactive.iface.encodeFunctionData('react', [logToReactiveRecord(BASE_SEPOLIA_ID, attackLog)]),
  });
  const cbEvent = reactAttack.logs
    .map((l) => reactive.iface.parseLog(l))
    .find((p) => p.name === 'Callback');
  assert.ok(cbEvent, 'Malicious proxy upgrade MUST emit Reactive Callback');
  assert.equal(Number(cbEvent.args.chain_id), BASE_SEPOLIA_ID);
  assert.equal(cbEvent.args._contract, shield.address);

  // Security check: Unauthorized attacker calling executeMitigation directly MUST REVERT
  const injectedPayload = injectRvmIdIntoCallbackPayload(cbEvent.args.payload, deployer.address);
  await assert.rejects(
    baseChain.sendTx(attacker, { to: shield.address, data: injectedPayload }),
    /Authorized sender only/
  );

  // Security check: CallbackProxy injecting WRONG rvmId MUST REVERT
  const wrongRvmPayload = injectRvmIdIntoCallbackPayload(cbEvent.args.payload, attacker.address);
  await assert.rejects(
    baseChain.sendTx(callbackProxy, { to: shield.address, data: wrongRvmPayload }),
    /Authorized RVM ID only/
  );

  // Simulate 2-second Reactive Omni loop -> Base Sepolia Callback Proxy executes mitigation!
  baseChain.advanceTime(2);
  const safeHarborBefore = await baseChain.getBalance(safeHarbor.address);
  const shieldGasBefore = await baseChain.getBalance(shield.address);
  const cbReceipt = await baseChain.sendTx(callbackProxy, {
    to: shield.address,
    data: injectedPayload,
  });

  // Verify atomic freeze + full 1.5 ETH evacuation to SafeHarbor + shield gas untouched!
  assert.equal(await baseChain.callView(vault.address, vault.iface, 'frozen'), true);
  assert.equal(await baseChain.getBalance(vault.address), 0n);
  assert.equal(await baseChain.getBalance(safeHarbor.address) - safeHarborBefore, ethers.parseEther('1.5'));
  assert.equal(await baseChain.getBalance(shield.address), shieldGasBefore);

  const shieldExecuted = cbReceipt.logs
    .filter((l) => l.address === shield.address)
    .map((l) => shield.iface.parseLog(l))
    .find((p) => p.name === 'ShieldExecuted');
  assert.ok(shieldExecuted, 'ShieldExecuted telemetry event must be emitted');
  assert.equal(Number(shieldExecuted.args.threatType), 1);
  assert.equal(Number(shieldExecuted.args.threatScore), 100);
  assert.equal(Number(shieldExecuted.args.endToEndSeconds), 2);
  assert.equal(shieldExecuted.args.evacuatedWei, ethers.parseEther('1.5'));

  // Attacker can no longer withdraw once frozen
  await assert.rejects(
    baseChain.sendTx(deployer, {
      to: vault.address,
      data: vault.iface.encodeFunctionData('withdraw', [ethers.parseEther('0.1')]),
    }),
    /VAULT_FROZEN/
  );

  // Replay of exact same incidentId MUST REVERT
  await assert.rejects(
    baseChain.sendTx(callbackProxy, { to: shield.address, data: injectedPayload }),
    /INCIDENT_ALREADY_PROCESSED/
  );

  // 5. SCENARIO 2 (ADMIN TAKEOVER) + Timestamp Cooldown verification
  await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('resetAfterGovernanceReview', []),
  });
  await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('deposit', []),
    value: ethers.parseEther('0.8'),
  });

  const adminTx = await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('changeAdmin', [rogueAdmin]),
  });
  const adminLog = adminTx.logs.find((l) => l.topics[0] === ethers.id('AdminChanged(address,address)'));
  const reactAdmin = await reactiveVM.sendTx(deployer, {
    to: reactive.address,
    data: reactive.iface.encodeFunctionData('react', [logToReactiveRecord(BASE_SEPOLIA_ID, adminLog)]),
  });
  const adminCb = reactAdmin.logs.map((l) => reactive.iface.parseLog(l)).find((p) => p.name === 'Callback');
  const adminPayload = injectRvmIdIntoCallbackPayload(adminCb.args.payload, deployer.address);

  // Within 5s timestamp cooldown -> MUST REVERT with COOLDOWN_ACTIVE
  baseChain.advanceTime(2);
  await assert.rejects(
    baseChain.sendTx(callbackProxy, { to: shield.address, data: adminPayload }),
    /COOLDOWN_ACTIVE/
  );

  // After 5s timestamp cooldown passes -> EXECUTES & evacuates 0.8 ETH!
  baseChain.advanceTime(4);
  const safeBefore2 = await baseChain.getBalance(safeHarbor.address);
  await baseChain.sendTx(callbackProxy, { to: shield.address, data: adminPayload });
  assert.equal(await baseChain.getBalance(safeHarbor.address) - safeBefore2, ethers.parseEther('0.8'));
  assert.equal(await baseChain.callView(vault.address, vault.iface, 'frozen'), true);

  // 6. SCENARIO 3 (RAPID DRAIN FILTERING): 10% ignored vs 45% triggers evacuation!
  await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('resetAfterGovernanceReview', []),
  });
  await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('deposit', []),
    value: ethers.parseEther('2.0'),
  });

  // 10% drain (< 25% threshold) -> ignored!
  const smallDrainTx = await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('triggerRapidDrain', [1000]),
  });
  const smallDrainLog = smallDrainTx.logs.find(
    (l) => l.topics[0] === ethers.id('LargeDrainDetected(address,uint256,uint256,uint64)')
  );
  const reactSmall = await reactiveVM.sendTx(deployer, {
    to: reactive.address,
    data: reactive.iface.encodeFunctionData('react', [logToReactiveRecord(BASE_SEPOLIA_ID, smallDrainLog)]),
  });
  assert.equal(
    reactSmall.logs.map((l) => reactive.iface.parseLog(l)).some((p) => p.name === 'Callback'),
    false,
    'Sub-threshold 10% drain must NOT trigger freeze'
  );

  // 45% drain (>= 25% threshold) -> triggers evacuation!
  baseChain.advanceTime(6);
  const bigDrainTx = await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('triggerRapidDrain', [4500]),
  });
  const bigDrainLog = bigDrainTx.logs.find(
    (l) => l.topics[0] === ethers.id('LargeDrainDetected(address,uint256,uint256,uint64)')
  );
  const reactBig = await reactiveVM.sendTx(deployer, {
    to: reactive.address,
    data: reactive.iface.encodeFunctionData('react', [logToReactiveRecord(BASE_SEPOLIA_ID, bigDrainLog)]),
  });
  const bigCb = reactBig.logs.map((l) => reactive.iface.parseLog(l)).find((p) => p.name === 'Callback');
  assert.ok(bigCb, '45% drain MUST trigger Reactive Callback');

  const safeBefore3 = await baseChain.getBalance(safeHarbor.address);
  await baseChain.sendTx(callbackProxy, {
    to: shield.address,
    data: injectRvmIdIntoCallbackPayload(bigCb.args.payload, deployer.address),
  });
  assert.equal(await baseChain.getBalance(safeHarbor.address) - safeBefore3, ethers.parseEther('2.0'));

  // 7. SCENARIO 4: Dynamic Policy Sync from FlashSentinelRegistry -> ReactVM
  const vault2 = await baseChain.deploy(deployer, vaultArt, [implV1, initialAdmin], 0n);
  const enroll2Tx = await baseChain.sendTx(deployer, {
    to: registry.address,
    data: registry.iface.encodeFunctionData('enrollVault', [
      vault2.address,
      safeHarbor.address,
      allowlistedV2,
      1500,
    ]),
  });
  const enroll2Log = enroll2Tx.logs.find(
    (l) => l.topics[0] === ethers.id('VaultEnrolled(address,address,address,uint16,uint64)')
  );
  const reactSync = await reactiveVM.sendTx(deployer, {
    to: reactive.address,
    data: reactive.iface.encodeFunctionData('react', [logToReactiveRecord(BASE_SEPOLIA_ID, enroll2Log)]),
  });
  assert.ok(
    reactSync.logs.map((l) => reactive.iface.parseLog(l)).some((p) => p.name === 'PolicySyncedInVM'),
    'Dynamic VaultEnrolled event must sync policy inside ReactVM'
  );
  const syncedPolicy = await reactiveVM.callView(reactive.address, reactive.iface, 'vmPolicies', [vault2.address]);
  assert.equal(Number(syncedPolicy.maxDrainBps), 1500);
  assert.equal(syncedPolicy.active, true);

  // Confirm total incident metrics
  assert.equal(Number(await baseChain.callView(shield.address, shield.iface, 'getIncidentCount')), 3);
  assert.equal(Number(await reactiveVM.callView(reactive.address, reactive.iface, 'vmCallbacksTriggered')), 3);
  assert.equal(Number(await reactiveVM.callView(reactive.address, reactive.iface, 'vmBenignIgnored')), 2);
});
