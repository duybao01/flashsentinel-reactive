import rawProof from '../../deployments/live-proof.json' with { type: 'json' };

export const LIVE_PROOF = {
  deployed: true,
  deployedAt: rawProof.deployedAt,
  deployer: rawProof.deployer,
  safeHarbor: rawProof.safeHarbor,
  contracts: rawProof.contracts,
  scenarios: rawProof.scenarios,
  crossChainProof: rawProof.crossChainProof,
  dynamicSubscribeProof: rawProof.dynamicSubscribeProof,
  cooldownHardening: rawProof.cooldownHardening,
} as const;
