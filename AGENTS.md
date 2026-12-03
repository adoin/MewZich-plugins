# Plugin maintenance boundaries

- Modify only the requested plugin or tooling; preserve user changes. Read-only architecture references ../ultra-bar and ../ultra-bar-plugins have no assumed code-copy license.
- First-level plugin.json, stable reverse-domain ID, numeric X.Y.Z versions and API version1. Changing released behavior requires a version bump; never overwrite immutable release assets.
- Validate with `node scripts/market.mjs validate`; set MEWZICH_SDK_ROOT to the audited SDK checkout. No Rust build is required for declarative panel/DSP plugins.
- Put temporary package output in PI_SCRATCH_DIR or system temp via MEWZICH_PACKAGE_DIR. package is offline; publish mutates GitHub and requires explicit authorization.
- sdk-ref.txt may be main only during bootstrap. Pin an actual audited40-character commit afterward; always record the actual SDK resolved SHA. Do not invent commits.
- Keep published single-plugin tags <id>/v<version> latest=false and complete schema2 market/<commit> snapshots latest=true. Same versions reuse old bytes; no downgrade, clobber, Pages, cross-repo dispatch, or extra PAT.
- Only the publish job may use this repository's GITHUB_TOKEN contents:write. SDK checkout is read-only. PR validation must not publish. Do not cancel an active publishing run.
- User keys never enter plugin JSON, logs, command lines, notes or artifacts. No arbitrary code/native-library execution in this declarative protocol.
- Third-party/foobar reuse requires applicable license and SDK review; otherwise independently implement documented interfaces. Do not claim complete dependency audits.
- Do not commit/push or trigger CI/Release without explicit user instruction.
