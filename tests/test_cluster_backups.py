import pytest
from core.execution.cluster_service import CLUSTERS, ClusterService, ClusterError
from tests.test_cluster_service import FakeSSH, make, wait


class HostRecordingSSH(FakeSSH):
    hosts = []
    def __init__(self, profile, known_hosts, key, prompt_handler=None):
        HostRecordingSSH.hosts.append(profile.host)
        FakeSSH.__init__(self, profile, known_hosts, key, prompt_handler)


def connect_to(svc, cluster):
    svc.handle({'action': 'connect', 'changes': {'username': 'matt', 'clusterID': cluster}})
    wait(svc, lambda s: s['prompt'])
    svc.handle({'action': 'answer', 'answers': ['1']})
    return wait(svc, lambda s: s['connection'] == 'connected')


def test_nibi_is_primary_and_backups_are_marked():
    by = {c['id']: c for c in CLUSTERS}
    assert CLUSTERS[0]['id'] == 'nibi' and not by['nibi']['backup'] and by['nibi']['autoSession']
    assert by['fir']['backup'] and by['rorqual']['backup'] and not by['fir']['autoSession']


def test_backup_is_chosen_explicitly_and_connects_to_that_host(tmp_path):
    HostRecordingSSH.hosts.clear()
    svc = make(tmp_path, HostRecordingSSH)
    st = connect_to(svc, 'fir')
    assert HostRecordingSSH.hosts == ['fir.alliancecan.ca'] and st['destination'] == 'matt@fir.alliancecan.ca'


def test_switching_cluster_clears_allocation_and_needs_disconnect(tmp_path):
    svc = make(tmp_path)
    svc.handle({'action': 'save', 'changes': {'username': 'matt', 'allocation': 'rrg-hup_gpu'}})
    svc.handle({'action': 'save', 'changes': {'clusterID': 'rorqual'}})
    assert svc.state()['settings']['allocation'] == '' and svc.state()['destination'] == 'matt@rorqual.alliancecan.ca'
    svc2 = make(tmp_path / 'x' if (tmp_path / 'x').mkdir() is None else tmp_path)
    connect_to(svc2, 'nibi')
    with pytest.raises(ClusterError, match='Disconnect'):
        svc2.handle({'action': 'save', 'changes': {'clusterID': 'fir'}})


def test_unknown_cluster_and_other_host_rejected(tmp_path):
    svc = make(tmp_path)
    with pytest.raises(ClusterError): svc.handle({'action': 'save', 'changes': {'clusterID': 'cedar'}})
    with pytest.raises(ClusterError, match='Supported'): svc.handle({'action': 'save', 'changes': {'clusterID': 'other', 'customHost': 'evil.example.com'}})


def test_state_is_stored_per_cluster(tmp_path):
    svc = make(tmp_path)
    svc.handle({'action': 'save', 'changes': {'username': 'matt', 'clusterID': 'nibi'}}); a = svc._owner()
    svc.handle({'action': 'save', 'changes': {'clusterID': 'fir'}}); b = svc._owner()
    assert a != b and a.startswith('nibi.') and b.startswith('fir.')


def test_backup_job_request_has_no_nibi_partition(tmp_path):
    svc = make(tmp_path)
    svc.handle({'action': 'save', 'changes': {'username': 'matt', 'clusterID': 'fir'}})
    assert svc.cluster['partition'] == '' and svc.cluster['gres'] == 'h100:1' and svc.cluster['session_gpu'] == 'h100'
