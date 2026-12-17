import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {
  describeRlDiffusionStatus,
  normalizeOwnerRlDiffusionRun,
  readNativeRun,
  readNativeRuns,
  readNativeRunSDF,
} from '../src/ownerRuns.js';
import {ownerCatalogLabel} from '../src/ownerResourceStatus.js';

const reply = (status, body, textBody) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
  text: async () => (textBody !== undefined ? textBody : JSON.stringify(body)),
});

test('readNativeRuns, readNativeRun and readNativeRunSDF use authenticated same-origin GETs', async () => {
  const calls = [];
  const runs = await readNativeRuns('rl_diffusion', async (url, options) => {
    calls.push({url, options});
    return reply(200, {runs: [{run_id: '11111111-2222-3333-4444-555555555555', state: 'COMPLETE_VERIFIED'}]});
  });
  assert.equal(calls[0].url, '/api/hulab/native-runs?algorithm=rl_diffusion');
  assert.equal(calls[0].options.method, 'GET');
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.equal(runs.length, 1);

  const detail = await readNativeRun('11111111-2222-3333-4444-555555555555', async (url) => {
    calls.push({url});
    return reply(200, {run_id: '11111111-2222-3333-4444-555555555555', algorithm_id: 'rl_diffusion'});
  });
  assert.equal(calls[1].url, '/api/hulab/native-runs/11111111-2222-3333-4444-555555555555');
  assert.equal(detail.algorithm_id, 'rl_diffusion');

  const sdf = await readNativeRunSDF('11111111-2222-3333-4444-555555555555', async (url) => {
    calls.push({url});
    return reply(200, {}, 'MOLBLOCK\nM  END\n$$$$\n');
  });
  assert.equal(calls[2].url, '/api/hulab/native-runs/11111111-2222-3333-4444-555555555555/sdf');
  assert.match(sdf, /M  END/);

  await assert.rejects(readNativeRun('../escape', () => assert.fail('must not fetch')), /Invalid/);
  await assert.rejects(readNativeRunSDF('bad id', () => assert.fail('must not fetch')), /Invalid/);
});

test('normalizeOwnerRlDiffusionRun converts verified records into RLDiffusionPanel format', () => {
  const normalized = normalizeOwnerRlDiffusionRun({
    run_id: 'aaaaaaaa-1111-2222-3333-444444444444',
    algorithm_id: 'rl_diffusion',
    state: 'COMPLETE_VERIFIED',
    execution: 'compute_canada',
    has_sdf: true,
    mapped_request: {num_molecules: 3, batch_size: 2, conditions: {qed: 0.9}},
    result: {
      num_generated: 3,
      num_valid: 2,
      seed: 42,
      cluster_job: '4242',
      gpu: 'NVIDIA H100',
      condition_overrides: {qed: 0.9},
      molecules: [
        {index: 0, valid: true, smiles: 'CCO', conditioning_targets: {qed: 0.9, sas: 2.1}, flags: []},
        {index: 1, valid: false, smiles: 'BAD', conditioning_targets: {}},
        {index: 2, valid: true, smiles: 'c1ccccc1', conditioning_targets: {qed: 0.9}},
      ],
    },
    provenance: {execution: 'compute_canada', cluster: {slurm_job: '4242', gpu: 'NVIDIA H100'}},
  });

  assert.ok(normalized);
  assert.equal(normalized.model, 'rl-diffusion');
  assert.equal(normalized.source, 'cluster');
  assert.equal(normalized.runId, 'Slurm 4242');
  assert.equal(normalized.requested, 3);
  assert.equal(normalized.molecules.length, 2);
  assert.equal(normalized.molecules[0].index, 1);
  assert.equal(normalized.molecules[0].sampleIndex, 0);
  assert.equal(normalized.molecules[1].index, 3);
  assert.equal(normalized.molecules[1].sampleIndex, 2);
  assert.deepEqual(normalized.targets, {qed: 0.9});
  assert.equal(normalized.raw.ownerRunId, 'aaaaaaaa-1111-2222-3333-444444444444');
  assert.equal(normalized.raw.hasSdf, true);

  assert.equal(normalizeOwnerRlDiffusionRun({algorithm_id: 'rl_diffusion', state: 'FAILED', result: {molecules: []}}), null);
});

test('describeRlDiffusionStatus and ownerCatalogLabel report live RL-Diffusion runtime honestly', () => {
  const readyCluster = {
    nativeExecution: true,
    chatAvailable: true,
    algorithms: {rl_diffusion: {ready: true, execution: 'compute_canada', allocation: 'def-x'}},
    computeCanada: {available: true, ready: true, reason: ''},
  };
  const info = describeRlDiffusionStatus(readyCluster, 'en');
  assert.equal(info.ready, true);
  assert.equal(info.execution, 'compute_canada');
  assert.match(info.headline, /Compute Canada/);

  const notConnected = {
    nativeExecution: true,
    chatAvailable: false,
    algorithms: {rl_diffusion: {ready: false, execution: 'compute_canada', reason: 'Compute Canada is not connected.'}},
    computeCanada: {available: true, ready: false, reason: 'Compute Canada is not connected.'},
  };
  const pending = describeRlDiffusionStatus(notConnected, 'en');
  assert.equal(pending.ready, false);
  assert.equal(pending.needsClusterSetup, true);
  assert.match(pending.detail, /not connected/);

  const snap = {phase: 'ready', entries: new Map([['rl_diffusion', true], ['mac_amp', false]])};
  assert.equal(ownerCatalogLabel('rl-diffusion', snap, 'en', readyCluster), 'Local directory detected · Ready on Compute Canada (Nibi)');
  assert.equal(ownerCatalogLabel('rl-diffusion', snap, 'en', notConnected), 'Local directory detected · Compute Canada setup needed');
});

test('RL-Diffusion UI surfaces are wired in Settings, Model Status, AgentChat, RLDiffusionResult, and ComputeCanadaPanel', async () => {
  const settings = await readFile(new URL('../src/ModelSettings.jsx', import.meta.url), 'utf8');
  const start = settings.indexOf('if(ownerMode)return');
  const end = settings.indexOf('</section>;', start);
  assert.ok(settings.slice(start, end).includes('<RlDiffusionConnection/>'));

  const modelStatus = await readFile(new URL('../src/OwnerModelStatus.jsx', import.meta.url), 'utf8');
  assert.ok(modelStatus.includes('<RlDiffusionConnection'));
  assert.ok(modelStatus.includes('<OwnerVerifiedRlRuns'));

  const chat = await readFile(new URL('../src/AgentChat.jsx', import.meta.url), 'utf8');
  assert.ok(chat.includes('OwnerRLDiffusionResultCard'));
  assert.ok(chat.includes('computeCanadaRoute'));

  const result = await readFile(new URL('../src/RLDiffusionResult.jsx', import.meta.url), 'utf8');
  assert.ok(result.includes('readNativeRunSDF'));

  const cc = await readFile(new URL('../src/ComputeCanadaPanel.jsx', import.meta.url), 'utf8');
  assert.ok(cc.includes('OWNER_STATUS_EVENT'));
  assert.ok(!cc.includes('Algorithm jobs are not available yet.'));
});
