import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';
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
const OMNI_SYSTEM_ADDR = '0x8888888888888888888888888888888888888888';

function loadArtifact(name) {
  return JSON.parse(fs.readFileSync(path.join(ARTIFACTS_DIR, `${name}.json`), 'utf8'));
}

function compileMockSystem() {
  const src = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
contract MockOmniSystem {
  struct CallbackConfiguration_V_1_0 {
    uint256 chainId;
    address recipient;
    uint64 gasLimit;
    bytes payload;
  }
  event Subscribed(address indexed subscriber, uint256 chainId, address target, uint256 topic0);
  event Unsubscribed(address indexed subscriber, uint256 chainId, address target, uint256 topic0);
  event CallbackRequested(address indexed sender, uint256 chainId, address recipient, uint64 gasLimit, bytes payload);
  uint256 public subCount;
  receive() external payable {}
  function debt(address) external pure returns (uint256) { return 0; }
  function subscribe(uint256 c, address t, uint256 t0, uint256, uint256, uint256) external {
    subCount += 1;
    emit Subscribed(msg.sender, c, t, t0);
  }
  function unsubscribe(uint256 c, address t, uint256 t0, uint256, uint256, uint256) external {
    emit Unsubscribed(msg.sender, c, t, t0);
  }
  function requestCallbackV_1_0(CallbackConfiguration_V_1_0 memory cfg) external {
    emit CallbackRequested(msg.sender, cfg.chainId, cfg.recipient, cfg.gasLimit, cfg.payload);
  }
  function deliver(address reactiveContract, bytes calldata callData) external {
    (bool ok, bytes memory ret) = reactiveContract.call(callData);
    if (!ok) {
      assembly { revert(add(ret, 32), mload(ret)) }
    }
  }
}`;
  const out = JSON.parse(
    solc.compile(
      JSON.stringify({
        language: 'Solidity',
        sources: { 'MockOmniSystem.sol': { content: src } },
        settings: { evmVersion: 'cancun', outputSelection: { '*': { '*': ['abi', 'evm.deployedBytecode.object'] } } },
      })
    )
  );
  const c = out.contracts['MockOmniSystem.sol'].MockOmniSystem;
  return { abi: c.abi, deployedBytecode: '0x' + c.evm.deployedBytecode.object };
}

async function createLocalChain(initialTimestamp = 1796000000n) {
  const common = new Common({ chain: Mainnet, hardfork: Hardfork.Cancun });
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

  async function setCode(address, deployedBytecodeHex) {
    const addr = createAddressFromString(address);
    const acc = (await vm.stateManager.getAccount(addr)) || createAccount({});
    await vm.stateManager.putAccount(addr, acc);
    await vm.stateManager.putCode(addr, hexToBytes(deployedBytecodeHex));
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
      if (exec.returnValue && exec.returnValue.length >= 4) {
        try {
          if (bytesToHex(exec.returnValue).startsWith('0x08c379a0')) {
            reason = ethers.AbiCoder.defaultAbiCoder().decode(
              ['string'],
              '0x' + Buffer.from(exec.returnValue.slice(4)).toString('hex')
            )[0];
          } else {
            reason = bytesToHex(exec.returnValue).slice(0, 10);
          }
        } catch {
          // ignore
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
      logs,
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

  return { fund, setCode, getBalance, sendTx, callView, getStorageAt, advanceTime, deploy };
}

function compileProtectedVault() {
  const guardPath = 'contracts/interfaces/IFlashSentinelGuard.sol';
  const registryPath = 'contracts/FlashSentinelRegistry.sol';
  const fixturePath = 'ProtectedVaultFixture.sol';
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: {
      [guardPath]: { content: fs.readFileSync(path.resolve(__dirname, '..', guardPath), 'utf8') },
      [registryPath]: { content: fs.readFileSync(path.resolve(__dirname, '..', registryPath), 'utf8') },
      [fixturePath]: { content: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
import {FlashSentinelProtected} from "${guardPath}";
import {FlashSentinelRegistry} from "${registryPath}";

contract ProtectedVaultFixture is FlashSentinelProtected {
    constructor(address shield, address harbor, bool selfHarbor)
        FlashSentinelProtected(shield, selfHarbor ? address(this) : harbor) {}

    function deposit() external payable whenNotSentinelFrozen {}

    function enroll(FlashSentinelRegistry registry, address implementation, uint16 maxDrainBps) external {
        registry.enrollVault(address(this), sentinelSafeHarbor, implementation, maxDrainBps);
    }
}` },
    },
    settings: { evmVersion: 'cancun', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  const errors = (output.errors ?? []).filter((error) => error.severity === 'error');
  assert.equal(errors.length, 0, errors.map((error) => error.formattedMessage).join('\n'));
  const fixture = output.contracts[fixturePath].ProtectedVaultFixture;
  return { abi: fixture.abi, bytecode: '0x' + fixture.evm.bytecode.object };
}

test('registry requires vault consent before first enrollment and preserves policy ownership', async () => {
  const chain = await createLocalChain();
  const owner = ethers.Wallet.createRandom();
  const attacker = ethers.Wallet.createRandom();
  const safeHarbor = ethers.Wallet.createRandom().address;
  const implementation = '0x0000000000000000000000000000000000001111';
  await chain.fund(owner);
  await chain.fund(attacker);

  const registry = await chain.deploy(owner, loadArtifact('FlashSentinelRegistry'));
  const vault = await chain.deploy(owner, loadArtifact('MonitoredDeFiVault'), [implementation, owner.address]);
  const nonOwnable = await chain.deploy(owner, compileProtectedVault(), [owner.address, safeHarbor, false]);
  const enroll = (caller, target, harbor, bps = 2500) => chain.sendTx(caller, {
    to: registry.address,
    data: registry.iface.encodeFunctionData('enrollVault', [target, harbor, implementation, bps]),
  });
  const policyOf = (target) => chain.callView(registry.address, registry.iface, 'policies', [target]);
  const count = () => chain.callView(registry.address, registry.iface, 'getEnrolledCount');

  for (const target of [vault.address, nonOwnable.address, owner.address]) {
    await assert.rejects(enroll(attacker, target, attacker.address), { revertReason: 'NOT_VAULT_OWNER' });
  }
  assert.equal(await count(), 0n);
  assert.equal(await chain.callView(
    registry.address, registry.iface, 'allowlistedImplementations', [vault.address, implementation]
  ), false);

  const vaultOwner = await chain.callView(vault.address, vault.iface, 'owner');
  assert.equal(vaultOwner, owner.address);
  await enroll(owner, vault.address, safeHarbor);
  assert.equal((await policyOf(vault.address)).vaultOwner, vaultOwner);
  assert.equal((await policyOf(vault.address)).safeHarbor, safeHarbor);
  await assert.rejects(enroll(attacker, vault.address, attacker.address), { revertReason: 'NOT_POLICY_OWNER' });
  await enroll(owner, vault.address, safeHarbor, 3000);
  assert.equal((await policyOf(vault.address)).maxDrainBps, 3000n);
  assert.equal(await count(), 1n);

  await chain.sendTx(owner, {
    to: nonOwnable.address,
    data: nonOwnable.iface.encodeFunctionData('enroll', [registry.address, implementation, 2500]),
  });
  assert.equal((await policyOf(nonOwnable.address)).vaultOwner, nonOwnable.address);

  await enroll(owner, owner.address, safeHarbor);
  assert.equal((await policyOf(owner.address)).vaultOwner, owner.address);
  assert.equal(await count(), 3n);
});

test('FlashSentinelProtected rejects invalid constructor addresses', async () => {
  const chain = await createLocalChain();
  const deployer = ethers.Wallet.createRandom();
  const harbor = ethers.Wallet.createRandom().address;
  await chain.fund(deployer);
  const fixture = compileProtectedVault();

  await assert.rejects(chain.deploy(deployer, fixture, [ethers.ZeroAddress, harbor, false]), /ZERO_SHIELD/);
  await assert.rejects(chain.deploy(deployer, fixture, [deployer.address, ethers.ZeroAddress, false]), /INVALID_SAFE_HARBOR/);
  await assert.rejects(chain.deploy(deployer, fixture, [deployer.address, harbor, true]), /INVALID_SAFE_HARBOR/);
});

test('FlashSentinelProtected restricts evacuation and freezes guarded deposits after sweeping ETH', async () => {
  const timestamp = 1796001000n;
  const chain = await createLocalChain(timestamp);
  const shield = ethers.Wallet.createRandom();
  const depositor = ethers.Wallet.createRandom();
  const harbor = ethers.Wallet.createRandom().address;
  await chain.fund(shield);
  await chain.fund(depositor);
  const fixture = compileProtectedVault();
  const { address, iface } = await chain.deploy(shield, fixture, [shield.address, harbor, false]);
  const deposit = { to: address, data: iface.encodeFunctionData('deposit'), value: ethers.parseEther('1.5') };
  const incident = ethers.id('protected-vault-incident');
  const evacuation = {
    to: address,
    data: iface.encodeFunctionData('emergencyFreezeAndEvacuate', [harbor, incident]),
  };

  assert.equal(await chain.callView(address, iface, 'sentinelShield'), shield.address);
  await chain.sendTx(depositor, deposit);
  await assert.rejects(chain.sendTx(depositor, evacuation), /ONLY_FLASH_SENTINEL_SHIELD/);
  await assert.rejects(chain.sendTx(shield, {
    to: address,
    data: iface.encodeFunctionData('emergencyFreezeAndEvacuate', [depositor.address, incident]),
  }), /UNEXPECTED_SAFE_HARBOR/);
  assert.equal(await chain.callView(address, iface, 'frozen'), false);
  assert.equal(await chain.callView(address, iface, 'lastThreatEventTimestamp'), 0n);
  assert.equal(await chain.getBalance(address), deposit.value);

  const harborBefore = await chain.getBalance(harbor);
  const { logs } = await chain.sendTx(shield, evacuation);
  assert.equal(await chain.getBalance(address), 0n);
  assert.equal(await chain.getBalance(harbor) - harborBefore, deposit.value);
  assert.equal(await chain.callView(address, iface, 'frozen'), true);
  assert.equal(await chain.callView(address, iface, 'lastThreatEventTimestamp'), timestamp);
  assert.equal(logs.length, 1);
  assert.equal(logs[0].address, address);
  const event = iface.parseLog(logs[0]);
  assert.equal(event.name, 'EmergencyFrozenAndEvacuated');
  assert.deepEqual(event.args.toArray(), [incident, harbor, deposit.value, timestamp]);

  await assert.rejects(chain.sendTx(depositor, deposit), /FLASH_SENTINEL_VAULT_FROZEN/);
  await assert.rejects(chain.sendTx(shield, evacuation), /FLASH_SENTINEL_VAULT_FROZEN/);
});

function compileTreasury() {
  const root = path.resolve(__dirname, '..');
  const example = 'examples/ERC4626FlashSentinelVault.sol';
  const guard = 'contracts/interfaces/IFlashSentinelGuard.sol';
  const token = 'TreasuryTestToken.sol';
  const output = JSON.parse(solc.compile(JSON.stringify({
    language: 'Solidity',
    sources: {
      [example]: { content: fs.readFileSync(path.join(root, example), 'utf8') },
      [guard]: { content: fs.readFileSync(path.join(root, guard), 'utf8') },
      [token]: { content: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;
contract TreasuryTestToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    constructor() { balanceOf[msg.sender] = 1000; }
    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        return true;
    }
    function transfer(address recipient, uint256 amount) external returns (bool) {
        balanceOf[msg.sender] -= amount;
        balanceOf[recipient] += amount;
        return true;
    }
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool) {
        allowance[sender][msg.sender] -= amount;
        balanceOf[sender] -= amount;
        balanceOf[recipient] += amount;
        return true;
    }
}` },
    },
    settings: { evmVersion: 'cancun', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } },
  })));
  const diagnostics = output.errors ?? [];
  assert.equal(diagnostics.length, 0, diagnostics.map(({ formattedMessage }) => formattedMessage).join('\n'));
  return [output.contracts[example].FlashSentinelTreasuryVault, output.contracts[token].TreasuryTestToken]
    .map(({ abi, evm }) => ({ abi, bytecode: '0x' + evm.bytecode.object }));
}

test('treasury adapter compiles cleanly and authenticated Shield freezes and sweeps ETH and ERC-20', async () => {
  const timestamp = 1796010000n;
  const chain = await createLocalChain(timestamp);
  const owner = ethers.Wallet.createRandom();
  const proxy = ethers.Wallet.createRandom();
  const stranger = ethers.Wallet.createRandom();
  const reactive = ethers.Wallet.createRandom().address;
  const harbor = ethers.Wallet.createRandom().address;
  const recipient = ethers.Wallet.createRandom().address;
  await chain.fund(owner);
  await chain.fund(proxy);
  await chain.fund(stranger);

  const [vaultArtifact, tokenArtifact] = compileTreasury();
  const token = await chain.deploy(owner, tokenArtifact);
  const registry = await chain.deploy(owner, loadArtifact('FlashSentinelRegistry'));
  const shield = await chain.deploy(owner, loadArtifact('FlashSentinelShield'), [proxy.address, reactive, registry.address, 5]);
  const vault = await chain.deploy(owner, vaultArtifact, [shield.address, harbor, token.address, owner.address]);
  const tx = ({ address, iface }, name, args = [], value = 0n) =>
    ({ to: address, data: iface.encodeFunctionData(name, args), value });
  const readToken = (address) => chain.callView(token.address, token.iface, 'balanceOf', [address]);
  const ethDeposit = tx(vault, 'deposit', [], ethers.parseEther('2'));
  const ethWithdrawal = tx(vault, 'withdrawETH', [ethers.parseEther('0.5'), recipient]);
  const tokenDeposit = tx(vault, 'depositToken', [400n]);
  const tokenWithdrawal = tx(vault, 'withdrawToken', [100n, recipient]);

  await chain.sendTx(owner, tx(registry, 'enrollVault', [vault.address, harbor, ethers.ZeroAddress, 2500]));
  await chain.sendTx(owner, tx(token, 'approve', [vault.address, 800n]));
  await chain.sendTx(owner, ethDeposit);
  await chain.sendTx(owner, tokenDeposit);
  await assert.rejects(chain.sendTx(stranger, ethWithdrawal), /ONLY_OWNER/);
  await chain.sendTx(owner, ethWithdrawal);
  const { logs } = await chain.sendTx(owner, tokenWithdrawal);
  const drain = logs.filter((log) => log.address === vault.address)
    .map((log) => vault.iface.parseLog(log)).find((log) => log.name === 'LargeDrainDetected');
  assert.deepEqual(drain.args.toArray(), [owner.address, 100n, 2500n, timestamp]);
  assert.equal(await chain.getBalance(recipient), ethers.parseEther('0.5'));
  assert.equal(await readToken(recipient), 100n);
  assert.equal(await chain.getBalance(vault.address), ethers.parseEther('1.5'));
  assert.equal(await readToken(vault.address), 300n);
  assert.equal(await chain.callView(vault.address, vault.iface, 'lastThreatEventTimestamp'), timestamp);

  const incident = ethers.id('treasury-adapter-mitigation');
  const callback = tx(shield, 'executeMitigation', [reactive, incident, vault.address, 3, 88, timestamp, ethers.id('token-drain')]);
  await assert.rejects(chain.sendTx(stranger, tx(vault, 'emergencyFreezeAndEvacuate', [harbor, incident])), /ONLY_FLASH_SENTINEL_SHIELD/);
  await assert.rejects(chain.sendTx(stranger, callback), /EVM Revert/);
  assert.equal(await chain.callView(vault.address, vault.iface, 'frozen'), false);

  chain.advanceTime(2n);
  await chain.sendTx(proxy, callback);
  assert.equal(await chain.callView(vault.address, vault.iface, 'frozen'), true);
  assert.equal(await chain.callView(vault.address, vault.iface, 'lastThreatEventTimestamp'), timestamp + 2n);
  assert.equal(await chain.callView(shield.address, shield.iface, 'getIncidentCount'), 1n);
  assert.equal(await chain.getBalance(vault.address), 0n);
  assert.equal(await readToken(vault.address), 0n);
  assert.equal(await chain.getBalance(harbor), ethers.parseEther('1.5'));
  assert.equal(await readToken(harbor), 300n);

  for (const operation of [ethDeposit, ethWithdrawal, tokenDeposit, tokenWithdrawal]) {
    await assert.rejects(chain.sendTx(owner, operation), /FLASH_SENTINEL_VAULT_FROZEN/);
  }
});

function logToOmniRecord(chainId, log) {
  return {
    chainId: BigInt(chainId),
    contractAddress: log.address,
    topic0: BigInt(log.topics[0] || '0x0'),
    topic1: BigInt(log.topics[1] || '0x0'),
    topic2: BigInt(log.topics[2] || '0x0'),
    topic3: BigInt(log.topics[3] || '0x0'),
    data: log.data,
    blockNumber: BigInt(log.blockNumber),
    opCode: 0n,
    blockHash: 0n,
    txHash: BigInt(log.txHash),
    logIndex: BigInt(log.logIndex),
  };
}

function injectCallbackSender(payloadHex, reactiveContractAddress) {
  const selector = payloadHex.slice(0, 10);
  const padded = ethers.zeroPadValue(reactiveContractAddress, 32).slice(2);
  return selector + padded + payloadHex.slice(10 + 64);
}

test('FlashSentinel Reactive Omni (0x8888...8888) dual-chain loop, dynamic subscribe & security invariants', async () => {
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

  const baseChain = await createLocalChain(1796001000n);
  await baseChain.fund(deployer, '50');
  await baseChain.fund(callbackProxy, '10');
  await baseChain.fund(attacker, '10');

  const lasnaOmni = await createLocalChain(1796001001n);
  await lasnaOmni.fund(deployer, '50');
  await lasnaOmni.fund(attacker, '10');
  const mockSys = compileMockSystem();
  const sysIface = new ethers.Interface(mockSys.abi);
  await lasnaOmni.setCode(OMNI_SYSTEM_ADDR, mockSys.deployedBytecode);

  const vaultArt = loadArtifact('MonitoredDeFiVault');
  const regArt = loadArtifact('FlashSentinelRegistry');
  const shieldArt = loadArtifact('FlashSentinelShield');
  const reactiveArt = loadArtifact('FlashSentinelReactive');

  // 1. Deploy Origin Vault + Registry on Base Sepolia
  const vault = await baseChain.deploy(deployer, vaultArt, [implV1, initialAdmin], ethers.parseEther('1.5'));
  const registry = await baseChain.deploy(deployer, regArt, []);

  // 2. Deploy FlashSentinelReactive FIRST on Lasna Omni (subscribes 5 topics via 0x8888...8888!)
  const reactive = await lasnaOmni.deploy(
    deployer,
    reactiveArt,
    [BASE_SEPOLIA_ID, BASE_SEPOLIA_ID, registry.address, vault.address, allowlistedV2, 2500, ethers.ZeroAddress],
    ethers.parseEther('1')
  );
  assert.equal(Number(await lasnaOmni.callView(OMNI_SYSTEM_ADDR, sysIface, 'subCount')), 5);

  // 3. Deploy FlashSentinelShield on Base Sepolia with immutable `_CALLBACK_SENDER = reactive.address`
  const shield = await baseChain.deploy(
    deployer,
    shieldArt,
    [callbackProxy.address, reactive.address, registry.address, 5n],
    ethers.parseEther('0.1')
  );

  // Wire shield on both chains
  await lasnaOmni.sendTx(deployer, {
    to: reactive.address,
    data: reactive.iface.encodeFunctionData('setShieldAddress', [shield.address]),
  });
  await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('setSentinelShield', [shield.address]),
  });
  await baseChain.sendTx(deployer, {
    to: registry.address,
    data: registry.iface.encodeFunctionData('enrollVault', [vault.address, safeHarbor.address, allowlistedV2, 2500]),
  });

  // Helper: deliver Base Sepolia log through 0x8888...8888 into reactive.react(...)
  const deliverLog = async (log) => {
    const reactCall = reactive.iface.encodeFunctionData('react', [logToOmniRecord(BASE_SEPOLIA_ID, log)]);
    return lasnaOmni.sendTx(deployer, {
      to: OMNI_SYSTEM_ADDR,
      data: sysIface.encodeFunctionData('deliver', [reactive.address, reactCall]),
    });
  };

  // Security check: direct call to react() by non-SYSTEM attacker MUST REVERT (onlySystem)
  const benignReceipt = await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('upgradeTo', [allowlistedV2]),
  });
  const benignLog = benignReceipt.logs.find((l) => l.topics[0] === ethers.id('Upgraded(address)'));
  await assert.rejects(
    lasnaOmni.sendTx(attacker, {
      to: reactive.address,
      data: reactive.iface.encodeFunctionData('react', [logToOmniRecord(BASE_SEPOLIA_ID, benignLog)]),
    })
  );

  // Scenario 0: Allowlisted upgrade -> BenignUpgradeIgnored, ZERO callback requested!
  const reactBenign = await deliverLog(benignLog);
  assert.equal(
    reactBenign.logs.some((l) => l.address === OMNI_SYSTEM_ADDR && sysIface.parseLog(l).name === 'CallbackRequested'),
    false
  );
  assert.equal(await baseChain.callView(vault.address, vault.iface, 'frozen'), false);

  // Scenario 1: Malicious proxy upgrade -> SYSTEM.requestCallbackV_1_0 -> Freeze + Evacuate 1.5 ETH!
  baseChain.advanceTime(1);
  const attack1 = await baseChain.sendTx(deployer, {
    to: vault.address,
    data: vault.iface.encodeFunctionData('upgradeTo', [rogueImpl]),
  });
  const react1 = await deliverLog(attack1.logs.find((l) => l.topics[0] === ethers.id('Upgraded(address)')));
  const cbReq1 = react1.logs
    .filter((l) => l.address === OMNI_SYSTEM_ADDR)
    .map((l) => sysIface.parseLog(l))
    .find((p) => p.name === 'CallbackRequested');
  assert.ok(cbReq1, 'Malicious proxy upgrade MUST call SYSTEM.requestCallbackV_1_0');
  assert.equal(cbReq1.args.recipient, shield.address);

  const validPayload1 = injectCallbackSender(cbReq1.args.payload, reactive.address);

  // Unauthorized sender & wrong callbackSender MUST REVERT
  await assert.rejects(baseChain.sendTx(attacker, { to: shield.address, data: validPayload1 }));
  await assert.rejects(
    baseChain.sendTx(callbackProxy, { to: shield.address, data: injectCallbackSender(cbReq1.args.payload, attacker.address) })
  );

  baseChain.advanceTime(2);
  const safeBefore = await baseChain.getBalance(safeHarbor.address);
  await baseChain.sendTx(callbackProxy, { to: shield.address, data: validPayload1 });
  assert.equal(await baseChain.callView(vault.address, vault.iface, 'frozen'), true);
  assert.equal(await baseChain.getBalance(safeHarbor.address) - safeBefore, ethers.parseEther('1.5'));

  // Replay MUST revert
  await assert.rejects(baseChain.sendTx(callbackProxy, { to: shield.address, data: validPayload1 }), /INCIDENT_ALREADY_PROCESSED/);

  // Scenario 2: Dynamic runtime subscription inside react() when Vault #2 enrolls!
  const vault2 = await baseChain.deploy(deployer, vaultArt, [implV1, initialAdmin], 0n);
  const enroll2 = await baseChain.sendTx(deployer, {
    to: registry.address,
    data: registry.iface.encodeFunctionData('enrollVault', [vault2.address, safeHarbor.address, allowlistedV2, 1500]),
  });
  const enrollLog = enroll2.logs.find((l) => l.topics[0] === ethers.id('VaultEnrolled(address,address,address,uint16,uint64)'));
  await deliverLog(enrollLog);
  // subCount increases by +3 (Upgraded, AdminChanged, LargeDrainDetected) dynamically inside react()!
  assert.equal(Number(await lasnaOmni.callView(OMNI_SYSTEM_ADDR, sysIface, 'subCount')), 8);

  // Verify Scenario 3: AdminChanged evacuation after cooldown window
  await baseChain.sendTx(deployer, { to: vault.address, data: vault.iface.encodeFunctionData('resetAfterGovernanceReview', []) });
  await baseChain.sendTx(deployer, { to: vault.address, data: vault.iface.encodeFunctionData('deposit', []), value: ethers.parseEther('0.8') });
  const adminTx = await baseChain.sendTx(deployer, { to: vault.address, data: vault.iface.encodeFunctionData('changeAdmin', [rogueAdmin]) });
  const reactAdmin = await deliverLog(adminTx.logs.find((l) => l.topics[0] === ethers.id('AdminChanged(address,address)')));
  const cbReq2 = reactAdmin.logs.filter((l) => l.address === OMNI_SYSTEM_ADDR).map((l) => sysIface.parseLog(l)).find((p) => p.name === 'CallbackRequested');
  baseChain.advanceTime(6);
  const safeBefore2 = await baseChain.getBalance(safeHarbor.address);
  await baseChain.sendTx(callbackProxy, { to: shield.address, data: injectCallbackSender(cbReq2.args.payload, reactive.address) });
  assert.equal(await baseChain.getBalance(safeHarbor.address) - safeBefore2, ethers.parseEther('0.8'));
  assert.equal(Number(await baseChain.callView(shield.address, shield.iface, 'getIncidentCount')), 2);
});
