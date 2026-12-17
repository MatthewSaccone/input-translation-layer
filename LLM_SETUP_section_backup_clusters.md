## Backup clusters (Fir, Rorqual)

- Settings → Compute Canada now lists Nibi (primary, `rrg-hup` GPU allocation) and Fir and Rorqual as backups (`def-hup-ab`, opportunistic priority). The person picks the cluster; the app never switches on its own.
- Jobs, deployments and labels are stored per cluster (`host|username`). RL-Diffusion must be deployed on each cluster separately. Changing cluster clears the saved allocation and requires disconnecting first.
- Nibi-only settings (partition `gpubase_bygpu_b1`, 1g.10gb GPU slice, automatic GPU session on connect) are per-cluster fields in `CLUSTERS`; backups use `--gpus=h100:1`, no partition, and start the GPU session only when a run is confirmed.
- Host keys: the app still refuses unknown or changed host keys. Add each backup host once with `ssh matthew9@fir.alliancecan.ca` and compare the fingerprint with the Alliance documentation.
- Not verified against the real clusters (GPU request strings, module versions, wheel availability, queue behaviour).
