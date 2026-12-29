# Record dictionary

| Record | Meaning and storage |
|---|---|
| Workspace, membership, channel | UUID, name, signed-in member UUID and server role. Per-workspace unique slug with generated channel UUID and active/previous bundle digests. |
| Service zone, segment | Original demo_grid IDs, checkpoint scope, schematic x/y, synthetic age in days, directed distances in metres. |
| Report, issue | A submitted report initially opens one concern. Activity payload preserves original text, optional asserted pin, category, reporter count, consequence, duplicate parent, status and later link changes. |
| Observation, inspection result | Target UUID, segment, device observation timestamp, scope, category, finding, independent attestation and notes. Inadequate, unsupported or unassessed views cannot reset age. |
| Evidence asset, suggestion | Original and redacted JPEG in a scoped device store. Only the derivative can enter private storage. Raw model scores, artifact hash and pixel coordinates are suggestions. |
| Task, plan, stop | Issue, repair or audit intent. Stop has node, queue, service estimate, priority terms and reason. Plan snapshot includes seed, ordered visits, path, minutes, end policy and exclusions. |
| Claim, decision, flag, activity | Append-only tagged events with UUID, v1, actor, workspace, device creation time, expected and resulting revision, reason and optional server timestamp. Decisions are distinct from machine output. |
| Outbox | Client event ID, retry state, reserved path and error. Acknowledgement requires receipt and uploaded derivative when present. |
| Experiments and models | Registry, manifest, split hash, code SHA, runtime and separate device receipt. Published channel points at a checksum-addressed ZIP. |

See [contracts](../packages/domain/index.ts) for explicit transitions. A reviewer can request evidence, accept a scoped independent negative observation, or reopen an accepted record. A resident can flag a disputed closure. History remains accessible. Reviewed resolution is the workspace's decision alone.
