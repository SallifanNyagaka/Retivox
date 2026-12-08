# Development status

## Release provenance

- Source baseline for the consolidation is GitHub main `26b1ab2` plus distribution commit `8facbc0`. The latter contains the mainline account lifecycle, platform layout and Daraja callback fixes. The older local main at `32ef49f` had uncommitted work and a separate variant of the overview change. The release variant already includes conditional sections, card navigation and narrow-screen layout.
- The approved Retivox icon pack was extracted and verified. Standalone symbol masters, Android legacy/adaptive resources, Windows ICO, PWA icons and web/favicon assets are being integrated for version `0.1.3+2008`.
- The release website was previewed on `8facbc0` while production was on `26b1ab2`. GitHub main advanced to `b0fc2a8` and Vercel recorded a successful production deployment from that commit. Unauthenticated HTTP checks verified the marketing home, pricing, downloads, support, privacy, terms and account deletion pages on `retivox.vercel.app`. The `/app` response uses the Next.js browser redirect to `/login`.
- The Windows 0.1.1 build script omitted the lifecycle define. Standard Android packaging omitted it as well. The release scripts now share lifecycle and provenance defines. Settings distinguishes build configuration from the password session requirement and the server remains responsible for closure authorization.
- Migration 140 is recorded as applied on 2026-12-02 in the schema ledger. Production closure must be checked with a synthetic owner before release. No database changes are part of this fix.
- Windows canonical installer registration and current desktop shortcut point to `%LOCALAPPDATA%\Retivox` (0.1.1+2). A separate 0.1.0+1 copy and Start menu shortcut exist under `%LOCALAPPDATA%\Programs\Retivox`. Preserve both paths until the release upgrade is verified.

## Release acceptance

Record evidence for the exact commit before changing these items to verified.

- Verified stable Windows release `v0.1.2` is published at <https://github.com/SallifanNyagaka/retivox-releases/releases/tag/v0.1.2>. Asset: `retivox-windows-x64-0.1.2-setup.exe`, 18,163,252 bytes, SHA-256 `BE11F6BC30717BB7DCCB1B2D95EB919C115BA6DBEEDDAD46DE860D805299FA0`, unsigned NSIS installer from source commit `462774c683a9cd2a235fb46ff3fecca9f6456599`.
- Public downloads verification passed. `/downloads` displays the stable Windows installer and checksum links from GitHub Releases.
- The public release metadata endpoint remains cache-sensitive and may briefly report no release immediately after publication; the public downloads page and GitHub API now expose `v0.1.2`.
- Production marketing, web entry and legal routes passed HTTP checks. Responsive layout, signed-in navigation and installed PWA behavior require browser and device verification.
- Account closure in installed Windows and Android builds: pending synthetic account exercise.
- Public external support-assisted deletion: pending verified contact and delivery test.
- Windows stable installer and official download: published and publicly downloadable. Clean-machine and upgrade verification remain pending.
- A Play upload keystore was generated for the first upload and stored outside the source repository. The secure `key.properties` file is ignored by Git. AAB: `apps/flutter/build/app/outputs/bundle/release/app-release.aab`, 77,285,375 bytes, SHA-256 `9C1B54AE5B322BFC8D07D2C7C5B7AEAB7F4BBA60004147ED20C928528F2E3189`, version `0.1.2`, version code `2007`, target SDK `36`, signed upload certificate `CN=Retivox, OU=Mobile, O=Retivox, L=Nairobi, ST=Nairobi, C=KE`.
- Branded release `0.1.3+2008` source commit: `7a7701ac0699da8803f55f07b8819eeefd214bf1`. The approved icon pack is integrated for Android launcher/adaptive resources, Windows ICO, web/PWA icons and the 512×512 Play icon.
- Branded Windows installer: `apps/flutter/dist/windows/retivox-windows-x64-0.1.3-setup.exe`, 18,286,900 bytes, SHA-256 `A9EC9E994C532C515C6A099E2C33D6D6AADFF6EF4F95C7863DA741942C55A3DD`, unsigned. It is published as stable release `v0.1.3` and is installed and running at `C:\Users\ADMIN\AppData\Local\Retivox\retivox_client.exe` as `0.1.3+2008`.
- Branded Android APK: `apps/flutter/build/app/outputs/flutter-apk/app-release.apk`, SHA-256 `9A06CEE5819254ADDFF6344D30CF4EE23CDC5F13B56FEA154351410FF3783CF7`, version `0.1.3`, build `2008`, target SDK `36`, verified installed and launched on the connected phone.
- Branded signed Play AAB: `apps/flutter/build/app/outputs/bundle/release/app-release.aab`, SHA-256 `8B6F18897CB481182B4FD0EF18915C9DF8779AC98E71C0890E1F2BC202A454FC`, version `0.1.3`, build `2008`, target SDK `36`.
- Genuine Android screenshot: `docs/google-play-assets/screenshots/retivox-0.1.3.png`, 1080×2460 PNG.
- The Android local APK is signed with the existing debug identity and is not a Play upload artifact. Google Play upload and App Signing acceptance remain pending.
- Google Play reviewer owner account created through the normal registration flow: email `dosantechs@gmail.com`, business `Retivox Demo Store`, owner role, 30-day trial. Normal logout/login verification passed. The account has no platform-administrator access. Secure password retrieval: `C:\Users\ADMIN\.retivox-release\retivox-reviewer-credentials.txt`, protected outside Git. Reviewer sign-in instructions: open `https://retivox.vercel.app/login`, enter the registered email and the locally stored password.
- Reviewer demonstration data is isolated in `Retivox Demo Store`: one active Nairobi branch, one synthetic Demo Soda 500ml product, 24 bottles of stock, one Demo Nairobi Beverages supplier/delivery, and a KES 500 synthetic rent expense. The synthetic cash sale was not confirmed by the transaction page and remains unverified.
- The reviewer owner Settings → Delete owner account dialog was opened successfully without submission. It requires the current password, the `DELETE` confirmation, and explicit acknowledgement.
- GitHub reports that the source repository is currently public. A visibility change requires owner confirmation before changing the existing repository and deployment access.
- Play submission: listing draft exists in `docs/google-play-release.md`. Feature graphic, genuine release screenshots, final Data safety answers, reviewer access and owner confirmations are pending.
