# Development status

## Release provenance

- Source baseline for the consolidation is GitHub main `26b1ab2` plus distribution commit `8facbc0`. The latter contains the mainline account lifecycle, platform layout and Daraja callback fixes. The older local main at `32ef49f` had uncommitted work and a separate variant of the overview change. The release variant already includes conditional sections, card navigation and narrow-screen layout.
- The website was built and previewed on the release branch. GitHub main was still at the older commit when checked. Official hostname verification is required after production promotion.
- The Windows 0.1.1 build script omitted the lifecycle define. Standard Android packaging omitted it as well. The release scripts now share lifecycle and provenance defines. Settings distinguishes build configuration from the password session requirement and the server remains responsible for closure authorization.
- Migration 140 is recorded as applied on 2026-12-02 in the schema ledger. Production closure must be checked with a synthetic owner before release. No database changes are part of this fix.
- Windows canonical installer registration and current desktop shortcut point to `%LOCALAPPDATA%\Retivox` (0.1.1+2). A separate 0.1.0+1 copy and Start menu shortcut exist under `%LOCALAPPDATA%\Programs\Retivox`. Preserve both paths until the release upgrade is verified.

## Release acceptance

Record evidence for the exact commit before changing these items to verified.

- Production marketing, web entry, legal pages and PWA: pending hostname verification.
- Account closure in installed Windows and Android builds: pending synthetic account exercise.
- Public external support-assisted deletion: pending verified contact and delivery test.
- Windows stable installer and official download: pending verified replacement packaging, upgrade and publication.
- Play AAB, signing report and Android install: pending verified artifacts and on-device checks.
- Play submission: listing draft exists in `docs/google-play-release.md`. Feature graphic, genuine release screenshots, final Data safety answers, reviewer access and owner confirmations are pending.
