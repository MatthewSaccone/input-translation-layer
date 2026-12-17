"""Tests for completed RL-Diffusion connections across owner status, chat turn links, and native run/SDF APIs."""
from pathlib import Path
import json

import pytest
from fastapi.testclient import TestClient

from tests.test_cluster_runs import (
    BASE,
    CID,
    HEADERS,
    ORIGIN,
    RL_AGENT,
    chat,
    confirm,
    draft,
    select,
    turn,
    wait_idle,
    waiting_plan,
    world,  # noqa: F401 - pytest fixture
)


def test_owner_status_reports_cluster_rl_diffusion_readiness(world):
    status = world.client.get('/api/hulab/owner-status').json()
    rl = status['algorithms']['rl_diffusion']
    assert rl['ready'] is True
    assert rl['execution'] == 'compute_canada'
    assert rl['allocation'] == 'def-x'
    assert status['chat_available'] is True
    assert status['compute_canada']['allocation'] == 'def-x'

    world.svc.connection = 'disconnected'
    status = world.client.get('/api/hulab/owner-status').json()
    rl = status['algorithms']['rl_diffusion']
    assert rl['ready'] is False
    assert rl['execution'] == 'compute_canada'
    assert 'not connected' in (rl['reason'] or '')
    assert status['chat_available'] is False


def test_cluster_unavailable_reply_points_to_compute_canada_settings(world):
    draft(world)
    select(world)
    world.svc.connection = 'disconnected'
    assert turn(world, 1).status_code == 200
    reply = chat(world)['messages'][-1]['content']
    assert 'Settings → Compute Canada' in reply
    assert 'switch this chat to Local' not in reply


def test_completed_rl_run_exposes_turn_link_detail_and_sdf(world):
    c = waiting_plan(world)
    assert confirm(world, c).status_code == 200
    c = wait_idle(world)

    # Chat response annotates the assistant message index with the completed run metadata.
    turn_runs = c.get('turnRuns') or {}
    assert '1' in turn_runs
    link = turn_runs['1']
    run_id = link['runId']
    assert link['algorithmId'] == 'rl_diffusion'
    assert link['state'] == 'complete'

    # Native runs list endpoint exposes the verified RL-Diffusion run.
    listed = world.client.get('/api/hulab/native-runs?algorithm=rl_diffusion')
    assert listed.status_code == 200
    runs = listed.json()['runs']
    assert len(runs) == 1
    assert runs[0]['run_id'] == run_id
    assert runs[0]['state'] == 'COMPLETE_VERIFIED'
    assert runs[0]['execution'] == 'compute_canada'
    assert runs[0]['num_generated'] == 2
    assert runs[0]['num_valid'] == 2
    assert runs[0]['has_sdf'] is True

    # Native run detail returns verified molecules and provenance without exposing raw host output_dir.
    detail = world.client.get(f'/api/hulab/native-runs/{run_id}')
    assert detail.status_code == 200
    body = detail.json()
    assert body['run_id'] == run_id
    assert body['has_sdf'] is True
    assert 'output_dir' not in body['result']
    assert len(body['result']['molecules']) == 2
    assert body['result']['molecules'][0]['smiles'] == 'CCO'
    assert body['provenance']['cluster']['slurm_job'] == '4242'

    # SDF endpoint serves the verified molecules.sdf file.
    sdf_resp = world.client.get(f'/api/hulab/native-runs/{run_id}/sdf')
    assert sdf_resp.status_code == 200
    assert 'chemical/x-mdl-sdfile' in sdf_resp.headers['content-type']
    assert sdf_resp.text == 'x'

    # Unknown algorithm and invalid/missing run IDs fail safely.
    assert world.client.get('/api/hulab/native-runs?algorithm=unknown').status_code == 400
    assert world.client.get('/api/hulab/native-runs/not-a-valid-run-id-!!').status_code == 404
    assert world.client.get('/api/hulab/native-runs/00000000-0000-0000-0000-000000000000').status_code == 404
    assert world.client.get('/api/hulab/native-runs/00000000-0000-0000-0000-000000000000/sdf').status_code == 404

    # Signed-out access is rejected.
    world.client.cookies.clear()
    assert world.client.get('/api/hulab/native-runs').status_code == 401
    assert world.client.get(f'/api/hulab/native-runs/{run_id}').status_code == 401
    assert world.client.get(f'/api/hulab/native-runs/{run_id}/sdf').status_code == 401


def test_sdf_endpoint_refuses_symlinks_and_outside_paths(world, tmp_path):
    c = waiting_plan(world)
    assert confirm(world, c).status_code == 200
    c = wait_idle(world)
    run_id = c['turnRuns']['1']['runId']

    rec = world.bridge.store.get_run(run_id)
    out_dir = Path(rec['result']['output_dir'])
    outside = tmp_path / 'secret.sdf'
    outside.write_text('SECRET')
    sdf = out_dir / 'molecules.sdf'
    sdf.unlink()
    sdf.symlink_to(outside)

    assert world.client.get(f'/api/hulab/native-runs/{run_id}/sdf').status_code == 404
    assert world.client.get(f'/api/hulab/native-runs/{run_id}').json()['has_sdf'] is False


def test_reused_gpu_session_keeps_running_state_and_time_limit(world):
    c = waiting_plan(world)
    assert confirm(world, c).status_code == 200
    wait_idle(world)
    job = next(j for j in world.svc.state()['jobs'] if j['id'] == '4242')
    assert job['state'] == 'RUNNING'
    assert job['timeLimit'] == '03:00:00'

    # Re-registering the same session job for another request must not reset RUNNING back to PENDING.
    world.svc.register_run_job('4242', 'RL-Diffusion session', '/scratch/alice/hulab/jobs/rl-diffusion/run-2.out')
    job_after = next(j for j in world.svc.state()['jobs'] if j['id'] == '4242')
    assert job_after['state'] == 'RUNNING'
    assert job_after['timeLimit'] == '03:00:00'
