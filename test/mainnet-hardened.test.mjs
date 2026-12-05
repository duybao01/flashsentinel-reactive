import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import solc from 'solc';
import { ethers } from 'ethers';
import { Common, Mainnet, Hardfork } from '@ethereumjs/common';
import { createVM, runTx } from '@ethereumjs/vm';
import { createLegacyTx } from '@ethereumjs/tx';
import {
  bytesToHex,
  createAccount,
  createAddressFromString,
  createZeroAddress,
  hexToBytes,
} from '@ethereumjs/util';

const SYSTEM = '0x8888888888888888888888888888888888888888';
const ORIGIN_CHAIN_ID = 84532n;
const TIMESTAMP = 1796001000n;
const GAS_PRICE = 1_000_000_000n;
const ONE_ETH = ethers.parseEther('1');
const registryName = 'HardenedFlashSentinelRegistry';
const vaultName = 'HardenedEpochVault';
const reactiveName = 'HardenedFlashSentinelReactive';

// This local transport delivers real origin logs and records calls made by the Reactive contract.
const omniSource = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {IReactive} from "@reactive/src/interfaces/IReactive.sol";
import {ISystemContract} from "@reactive/src/interfaces/ISystemContract.sol";

contract LocalOmniTransport {
    event Subscribed(address indexed subscriber, uint256 chainId, address target, uint256 topic0);
    event CallbackRequested(address indexed sender, uint256 chainId, address recipient, uint64 gasLimit, bytes payload);

    function subscribe(uint256 chainId, address target, uint256 topic0, uint256, uint256, uint256) external {
        emit Subscribed(msg.sender, chainId, target, topic0);
    }

    function deliver(IReactive subscriber, IReactive.LogRecord calldata record) external {
        subscriber.react(record);
    }

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 calldata cfg) external {
        emit CallbackRequested(msg.sender, cfg.chainId, cfg.recipient, cfg.gasLimit, cfg.payload);
    }
}
`;

let artifacts;
let compilerVersion;
before(() => {
  compilerVersion = solc.version();
  assert.match(compilerVersion, /^0\.8\.29\+/);

  const paths = [
    ...[registryName, vaultName, reactiveName].map((name) => `examples/mainnet-hardened/${name}.sol`),
    'contracts/FlashSentinelShield.sol',
  ];
  const sources = Object.fromEntries(paths.map((file) =>
    [file, { content: readFileSync(new URL(`../${file}`, import.meta.url), 'utf8') }]));
  sources['LocalOmniTransport.sol'] = { content: omniSource };

  const input = {
    language: 'Solidity',
    sources,
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'cancun',
      outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object'] } },
    },
  };
  const output = JSON.parse(solc.compile(JSON.stringify(input), {
    import(importPath) {
      const libPath = importPath.replace(/^@reactive\//, 'lib/reactive-lib-omni/');
      return { contents: readFileSync(new URL(`../${libPath}`, import.meta.url), 'utf8') };
    },
  }));

  const diagnostics = output.errors ?? [];
  assert.equal(diagnostics.length, 0, diagnostics.map(({ formattedMessage }) => formattedMessage).join('\n'));
  artifacts = Object.assign({}, ...Object.values(output.contracts));
});

async function createLocalChain() {
  const common = new Common({ chain: Mainnet, hardfork: Hardfork.Cancun });
  const vm = await createVM({ common });
  let blockNumber = 100n;

  async function fund(wallet) {
    await vm.stateManager.putAccount(
      createAddressFromString(wallet.address),
      createAccount({ balance: ethers.parseEther('100') }),
    );
  }

  async function getBalance(address) {
    return (await vm.stateManager.getAccount(createAddressFromString(address)))?.balance ?? 0n;
  }

  async function setCode(address, bytecode) {
    const account = createAddressFromString(address);
    await vm.stateManager.putAccount(account, createAccount({}));
    await vm.stateManager.putCode(account, hexToBytes(bytecode));
  }

  async function sendTx(wallet, { to, data = '0x', value = 0n }) {
    const sender = createAddressFromString(wallet.address);
    const { nonce } = await vm.stateManager.getAccount(sender);
    const tx = createLegacyTx({
      nonce,
      to: to && createAddressFromString(to),
      data: hexToBytes(data),
      value,
      gasPrice: GAS_PRICE,
      gasLimit: 8_000_000n,
    }, { common }).sign(hexToBytes(wallet.privateKey));

    const block = {
      header: {
        number: ++blockNumber,
        timestamp: TIMESTAMP,
        coinbase: createZeroAddress(),
        difficulty: 0n,
        gasLimit: 30_000_000n,
        baseFeePerGas: GAS_PRICE,
        prevRandao: new Uint8Array(32),
        getBlobGasPrice: () => 1n,
      },
    };
    const result = await runTx(vm, { tx, block, skipBalance: false, skipHardForkValidation: true });
    const { execResult } = result;
    const txHash = bytesToHex(tx.hash());
    if (execResult.exceptionError) {
      const revertData = bytesToHex(execResult.returnValue);
      throw Object.assign(new Error(`EVM ${execResult.exceptionError.error}: ${revertData}`), {
        revertData,
        status: result.receipt.status,
      });
    }

    assert.equal(result.receipt.status, 1);
    return {
      createdAddress: result.createdAddress && ethers.getAddress(result.createdAddress.toString()),
      gasCost: result.totalGasSpent * GAS_PRICE,
      txHash,
      logs: execResult.logs.map(([address, topics, eventData], logIndex) => ({
        address: ethers.getAddress(bytesToHex(address)),
        topics: topics.map(bytesToHex),
        data: bytesToHex(eventData),
        blockNumber,
        txHash,
        logIndex,
      })),
    };
  }

  async function deploy(wallet, name, args = []) {
    const { abi, evm } = artifacts[name];
    const factory = new ethers.ContractFactory(abi, '0x' + evm.bytecode.object);
    const deployment = await factory.getDeployTransaction(...args);
    const receipt = await sendTx(wallet, { data: deployment.data });
    assert.ok(receipt.createdAddress, `deployment returned no address for ${name}`);
    return { address: receipt.createdAddress, iface: factory.interface };
  }

  async function read({ address, iface }, name, ...args) {
    const { execResult } = await vm.evm.runCall({
      to: createAddressFromString(address),
      data: hexToBytes(iface.encodeFunctionData(name, args)),
      gasLimit: 5_000_000n,
      isStatic: true,
    });
    assert.equal(execResult.exceptionError, undefined);
    const decoded = iface.decodeFunctionResult(name, bytesToHex(execResult.returnValue));
    return decoded.length === 1 ? decoded[0] : decoded;
  }

  return { fund, getBalance, setCode, sendTx, deploy, read };
}

function tx({ address, iface }, name, args = [], value = 0n) {
  return { to: address, data: iface.encodeFunctionData(name, args), value };
}

function events(receipt, { address, iface }, name) {
  const topic = iface.getEvent(name).topicHash;
  return receipt.logs.filter((log) => log.address === address && log.topics[0] === topic);
}

function event(receipt, contract, name) {
  const matches = events(receipt, contract, name);
  assert.equal(matches.length, 1, name);
  return contract.iface.parseLog(matches[0]).args;
}

async function expectRevert(promise, iface, name, expectedArgs = []) {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, 0);
    const decoded = iface.parseError(error.revertData);
    assert.equal(decoded?.name, name);
    assert.deepEqual(decoded.args.toArray(), expectedArgs);
    return true;
  });
}

async function deployOrigin() {
  const chain = await createLocalChain();
  const owner = ethers.Wallet.createRandom();
  const callbackProxy = ethers.Wallet.createRandom();
  const harbor = ethers.Wallet.createRandom().address;
  await chain.fund(owner);
  await chain.fund(callbackProxy);
  const registry = await chain.deploy(owner, registryName);
  const vault = await chain.deploy(owner, vaultName, [owner.address, owner.address]);
  return { chain, owner, callbackProxy, harbor, registry, vault };
}

async function wireShield({ chain, owner, callbackProxy, harbor, registry, vault }, reactiveAddress) {
  const shield = await chain.deploy(owner, 'FlashSentinelShield', [
    callbackProxy.address, reactiveAddress, registry.address, 0n,
  ]);
  await chain.sendTx(owner, tx(vault, 'setSentinelShield', [shield.address]));
  const fee = await chain.read(registry, 'minEnrollmentFee');
  await chain.sendTx(owner, tx(registry, 'enrollVault', [vault.address, harbor, ethers.ZeroAddress, 2500], fee));
  return shield;
}

function omniRecord(log) {
  return {
    chainId: ORIGIN_CHAIN_ID,
    contractAddress: log.address,
    topic0: BigInt(log.topics[0]),
    topic1: BigInt(log.topics[1] ?? '0x0'),
    topic2: BigInt(log.topics[2] ?? '0x0'),
    topic3: BigInt(log.topics[3] ?? '0x0'),
    data: log.data,
    blockNumber: log.blockNumber,
    opCode: 0n,
    blockHash: 0n,
    txHash: BigInt(log.txHash),
    logIndex: BigInt(log.logIndex),
  };
}

test('solc 0.8.29 compiles all three V2 contracts in memory', (t) => {
  for (const name of [registryName, vaultName, reactiveName]) {
    assert.ok(artifacts[name].evm.bytecode.object.length > 0, name);
  }
  t.diagnostic(`solc ${compilerVersion}: 3 V2 contracts, 0 errors, 0 warnings`);
});

test('paid enrollment blocks unpaid spam and records withdrawable fees', async (t) => {
  const { chain, owner, callbackProxy, harbor, registry, vault } = await deployOrigin();
  const args = [vault.address, harbor, ethers.ZeroAddress, 2500];
  const fee = await chain.read(registry, 'minEnrollmentFee');
  assert.equal(fee, ethers.parseEther('0.001'));

  await expectRevert(chain.sendTx(owner, tx(registry, 'enrollVault', args)), registry.iface,
    'InsufficientEnrollmentFee', [0n, fee]);
  assert.equal(await chain.read(registry, 'getEnrolledCount'), 0n);
  assert.equal(await chain.read(registry, 'enrollmentBonds', vault.address), 0n);

  const receipt = await chain.sendTx(owner, tx(registry, 'enrollVault', args, fee));
  assert.deepEqual(event(receipt, registry, 'VaultEnrolled').toArray(),
    [vault.address, harbor, ethers.ZeroAddress, 2500n, TIMESTAMP]);
  assert.equal(await chain.read(registry, 'getEnrolledCount'), 1n);

  const newFee = fee * 2n;
  await expectRevert(chain.sendTx(callbackProxy, tx(registry, 'setMinEnrollmentFee', [newFee])),
    registry.iface, 'Error', ['ONLY_OWNER']);
  await chain.sendTx(owner, tx(registry, 'setMinEnrollmentFee', [newFee]));
  await expectRevert(chain.sendTx(owner, tx(registry, 'enrollVault', args, fee)), registry.iface,
    'InsufficientEnrollmentFee', [fee, newFee]);

  const overpayment = newFee + 1n;
  const update = await chain.sendTx(owner, tx(registry, 'enrollVault', args, overpayment));
  assert.equal(event(update, registry, 'VaultEnrolled').vault, vault.address);
  assert.equal(await chain.read(registry, 'getEnrolledCount'), 1n);
  const feeTotal = fee + overpayment;
  assert.equal(await chain.read(registry, 'enrollmentBonds', vault.address), feeTotal);
  assert.equal(await chain.getBalance(registry.address), feeTotal);

  const withdraw = tx(registry, 'withdrawFees', [harbor, feeTotal]);
  await expectRevert(chain.sendTx(callbackProxy, withdraw), registry.iface, 'Error', ['ONLY_OWNER']);
  await chain.sendTx(owner, withdraw);
  assert.equal(await chain.getBalance(harbor), feeTotal);
  assert.equal(await chain.getBalance(registry.address), 0n);
  t.diagnostic('InsufficientEnrollmentFee; VaultEnrolled; owner withdrew collected fees');
});

test('Shield rejects a second freeze and governance isolates pre-evacuation balances', async (t) => {
  const origin = await deployOrigin();
  const { chain, owner, callbackProxy, harbor, vault } = origin;
  const reactiveAddress = ethers.Wallet.createRandom().address;
  const shield = await wireShield(origin, reactiveAddress);
  const alice = ethers.Wallet.createRandom();
  const bob = ethers.Wallet.createRandom();
  await chain.fund(alice);
  await chain.fund(bob);

  const initialEpoch = await chain.read(vault, 'vaultEpoch');
  const mitigation = (label) => tx(shield, 'executeMitigation', [
    reactiveAddress, ethers.id(label), vault.address, 2n, 95n, TIMESTAMP, ethers.id('admin change'),
  ]);
  const reset = tx(vault, 'resetAfterGovernanceReview');
  await expectRevert(chain.sendTx(owner, reset), vault.iface, 'VaultNotFrozen');

  const deposit = tx(vault, 'deposit', [], ONE_ETH);
  await chain.sendTx(alice, deposit);
  assert.equal(await chain.read(vault, 'balances', initialEpoch, alice.address), ONE_ETH);

  const firstFreeze = await chain.sendTx(callbackProxy, mitigation('first incident'));
  assert.equal(event(firstFreeze, shield, 'ShieldExecuted').evacuatedWei, ONE_ETH);
  assert.equal(await chain.read(vault, 'frozen'), true);
  assert.equal(await chain.getBalance(harbor), ONE_ETH);
  assert.equal(await chain.getBalance(vault.address), 0n);
  assert.equal(await chain.read(vault, 'totalDepositsWei'), 0n);

  await expectRevert(chain.sendTx(callbackProxy, mitigation('second incident')), vault.iface, 'VaultAlreadyFrozen');
  assert.equal(await chain.read(vault, 'incidentCount'), 1n);
  assert.equal(await chain.read(shield, 'getIncidentCount'), 1n);
  await expectRevert(chain.sendTx(alice, reset), vault.iface, 'Error', ['ONLY_OWNER']);
  await chain.sendTx(owner, reset);
  const epoch = await chain.read(vault, 'vaultEpoch');
  assert.equal(epoch, initialEpoch + 1n);
  assert.equal(await chain.read(vault, 'frozen'), false);

  await chain.sendTx(bob, deposit);
  const withdrawal = tx(vault, 'withdraw', [ONE_ETH]);
  assert.equal(await chain.read(vault, 'balances', initialEpoch, alice.address), ONE_ETH);
  assert.equal(await chain.read(vault, 'balances', epoch, alice.address), 0n);
  await expectRevert(chain.sendTx(alice, withdrawal), vault.iface, 'Error', ['INSUFFICIENT_BALANCE']);
  assert.equal(await chain.read(vault, 'balances', epoch, bob.address), ONE_ETH);
  assert.equal(await chain.getBalance(vault.address), ONE_ETH);

  const bobBefore = await chain.getBalance(bob.address);
  const withdrawn = await chain.sendTx(bob, withdrawal);
  assert.equal(event(withdrawn, vault, 'Withdrawn').amountWei, ONE_ETH);
  assert.equal(await chain.getBalance(bob.address) - bobBefore + withdrawn.gasCost, ONE_ETH);
  assert.equal(await chain.getBalance(vault.address), 0n);
  t.diagnostic(`VaultAlreadyFrozen; epoch ${initialEpoch} -> ${epoch}; Alice reverted; Bob withdrew 1 ETH`);
});

test('approved AdminChanged sends zero callbacks; unapproved AdminChanged reaches Shield', async (t) => {
  const origin = await deployOrigin();
  const { chain, owner, callbackProxy, harbor, registry, vault } = origin;
  const lasna = await createLocalChain();
  await lasna.fund(owner);
  await lasna.fund(callbackProxy);

  const transportArtifact = artifacts.LocalOmniTransport;
  const transport = { address: SYSTEM, iface: new ethers.Interface(transportArtifact.abi) };
  await lasna.setCode(SYSTEM, '0x' + transportArtifact.evm.deployedBytecode.object);
  const reactive = await lasna.deploy(owner, reactiveName, [
    ORIGIN_CHAIN_ID, ORIGIN_CHAIN_ID, registry.address, vault.address, ethers.ZeroAddress, 2500, ethers.ZeroAddress,
  ]);
  const shield = await wireShield(origin, reactive.address);
  await lasna.sendTx(owner, tx(reactive, 'setShieldAddress', [shield.address]));
  await chain.sendTx(owner, tx(vault, 'deposit', [], ONE_ETH));

  const approvedAdmin = ethers.Wallet.createRandom().address;
  const unapprovedAdmin = ethers.Wallet.createRandom().address;
  const approve = tx(reactive, 'setAllowlistedAdmin', [approvedAdmin, true]);
  await expectRevert(lasna.sendTx(callbackProxy, approve), reactive.iface, 'Error', ['ONLY_OWNER']);
  await lasna.sendTx(owner, approve);
  assert.equal(await lasna.read(reactive, 'allowlistedAdmins', approvedAdmin), true);

  async function adminRecord(newAdmin) {
    const receipt = await chain.sendTx(owner, tx(vault, 'changeAdmin', [newAdmin]));
    const logs = events(receipt, vault, 'AdminChanged');
    assert.equal(logs.length, 1);
    return omniRecord(logs[0]);
  }

  const approved = await adminRecord(approvedAdmin);
  await expectRevert(lasna.sendTx(owner, tx(reactive, 'react', [approved])), reactive.iface,
    'NotAuthorized', [owner.address, SYSTEM]);
  const benign = await lasna.sendTx(owner, tx(transport, 'deliver', [reactive.address, approved]));
  assert.deepEqual(event(benign, reactive, 'BenignAdminRotationIgnored').toArray(), [vault.address, approvedAdmin]);
  assert.equal(events(benign, transport, 'CallbackRequested').length, 0);
  assert.equal(events(benign, reactive, 'Callback').length, 0);
  assert.equal(await lasna.read(reactive, 'callbacksRequested'), 0n);
  assert.equal(await lasna.read(reactive, 'benignIgnored'), 1n);
  assert.equal(await chain.read(vault, 'frozen'), false);

  const unapproved = await adminRecord(unapprovedAdmin);
  const threat = await lasna.sendTx(owner, tx(transport, 'deliver', [reactive.address, unapproved]));
  const callback = event(threat, transport, 'CallbackRequested');
  const classified = event(threat, reactive, 'ThreatClassified');
  assert.equal(callback.sender, reactive.address);
  assert.equal(callback.chainId, ORIGIN_CHAIN_ID);
  assert.equal(callback.recipient, shield.address);
  assert.equal(callback.gasLimit, 2_000_000n);
  assert.equal(classified.threatType, 2n);
  assert.equal(classified.callbackRequested, true);
  assert.equal(await lasna.read(reactive, 'callbacksRequested'), 1n);

  const payloadArgs = shield.iface.decodeFunctionData('executeMitigation', callback.payload).toArray();
  assert.equal(payloadArgs[0], ethers.ZeroAddress);
  assert.equal(payloadArgs[1], classified.incidentId);
  assert.equal(payloadArgs[2], vault.address);
  payloadArgs[0] = callback.sender;
  const delivered = await chain.sendTx(callbackProxy, tx(shield, 'executeMitigation', payloadArgs));
  assert.equal(event(delivered, shield, 'ShieldExecuted').evacuatedWei, ONE_ETH);
  assert.equal(await chain.read(vault, 'frozen'), true);
  assert.equal(await chain.getBalance(harbor), ONE_ETH);
  t.diagnostic('BenignAdminRotationIgnored: 0 callbacks; unapproved rotation: 1 callback, ShieldExecuted');
});
