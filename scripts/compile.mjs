import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import solc from 'solc';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONTRACTS_DIR = path.join(ROOT, 'contracts');
const ARTIFACTS_DIR = path.join(ROOT, 'artifacts');

function readContractSources() {
  const sources = {};
  const files = fs.readdirSync(CONTRACTS_DIR).filter((f) => f.endsWith('.sol'));
  for (const file of files) {
    const rel = `contracts/${file}`;
    sources[rel] = {
      content: fs.readFileSync(path.join(CONTRACTS_DIR, file), 'utf8'),
    };
  }
  return sources;
}

function findImports(importPath) {
  const candidates = [
    path.resolve(ROOT, importPath),
    path.resolve(CONTRACTS_DIR, importPath),
    path.resolve(ROOT, importPath.replace(/^@reactive\//, 'lib/reactive-lib-omni/')),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return { contents: fs.readFileSync(candidate, 'utf8') };
    }
  }
  return { error: `Import not found: ${importPath}` };
}

function immutableNames(sources) {
  const names = new Map();
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (node.nodeType === 'VariableDeclaration' && node.mutability === 'immutable') {
      names.set(String(node.id), node.name);
    }
    Object.values(node).forEach(visit);
  }
  for (const source of Object.values(sources)) visit(source.ast);
  return names;
}

export function compileAll({ writeArtifacts = true } = {}) {
  const input = {
    language: 'Solidity',
    sources: readContractSources(),
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: 'cancun',
      outputSelection: {
        '*': {
          '': writeArtifacts ? [] : ['ast'],
          '*': ['abi', 'evm.bytecode.object', 'evm.deployedBytecode.object', 'evm.deployedBytecode.immutableReferences'],
        },
      },
    },
  };

  const output = JSON.parse(solc.compile(JSON.stringify(input), { import: findImports }));
  const errors = output.errors || [];
  const fatal = errors.filter((e) => e.severity === 'error');
  for (const err of errors) {
    console.log(`[solc:${err.severity}] ${err.formattedMessage.trim()}`);
  }
  if (fatal.length > 0) {
    throw new Error(`Solidity compilation failed with ${fatal.length} error(s)`);
  }

  if (writeArtifacts) fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const names = writeArtifacts ? null : immutableNames(output.sources);
  const compiled = {};

  for (const [sourceFile, contractMap] of Object.entries(output.contracts || {})) {
    if (!sourceFile.startsWith('contracts/')) continue;
    for (const [name, data] of Object.entries(contractMap)) {
      const bytecode = data.evm?.bytecode?.object || '';
      if (!bytecode) continue; // skip interfaces
      const artifact = {
        contractName: name,
        sourceName: sourceFile,
        abi: data.abi,
        bytecode: '0x' + bytecode,
        deployedBytecode: '0x' + (data.evm?.deployedBytecode?.object || ''),
      };
      if (writeArtifacts) {
        fs.writeFileSync(path.join(ARTIFACTS_DIR, `${name}.json`), JSON.stringify(artifact, null, 2), 'utf8');
        console.log(`Compiled ${name} (${Math.floor(bytecode.length / 2)} bytes)`);
      } else {
        artifact.immutableReferences = Object.fromEntries(
          Object.entries(data.evm.deployedBytecode.immutableReferences).map(([id, ranges]) => {
            const immutable = names.get(id);
            if (!immutable) throw new Error(`Missing compiler AST declaration for immutable ${id}`);
            return [immutable, ranges];
          }),
        );
      }
      compiled[name] = artifact;
    }
  }

  return compiled;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  compileAll();
}
