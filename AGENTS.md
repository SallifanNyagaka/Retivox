# Retivox repository instructions

- Read [REGRESSION_REGISTER.md](REGRESSION_REGISTER.md) before changing affected behavior. Preserve approved behavior unless the owner explicitly authorizes a change.
- Inspect the current integrated source before using files from older worktrees. Reconcile conflicting changes at the behavior level and preserve newer implementations.
- Add or update a focused regression test and the register when resolving a significant defect.
- Verify production feature flags and backend dependencies before packaging. Build release artifacts from the approved integrated source commit and record their checksums.
- Verify the executable path and version of the running installed applications. Verify production on its intended hostname and report preview deployments separately.
- Keep working features enabled when resolving build failures. Give specific configuration, authentication, eligibility, connectivity or backend failure messages in place of generic developer referrals.
- Report genuine blockers and distinguish implementation, build, installation, testing, deployment and publication.
