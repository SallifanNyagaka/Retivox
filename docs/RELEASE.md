# Retivox release guide

Retivox remains one monorepo and one Next.js deployment with Flutter clients and the existing Supabase backend. The Next.js root route is the public website; `/app` enters the web application at `/login`. Existing platform, authentication, API, callback and PWA routes remain on the same origin. The PWA manifest starts at `/login` so the public home page does not replace an installed business app's start screen.

## Approved branding

- Master assets: `release-assets/icon-pack/`
- Google Play icon: `docs/google-play-assets/retivox-icon-512.png`
- Feature graphic: `docs/google-play-assets/retivox-feature-graphic.png`
- Android launcher/adaptive resources: `apps/flutter/android/app/src/main/res/`
- Windows ICO: `apps/flutter/windows/runner/resources/app_icon.ico`
- PWA and web icons: `apps/web/public/`

## Public routes

- `/`: marketing site.
- `/app`, `/login`, `/register`: web application entry/authentication.
- `/platform`: Retivox platform console.
- `/pricing`, `/downloads`, `/support`, `/privacy`, `/terms`, `/account-deletion`: public information and distribution pages.
- `/api/public/releases`: sanitized cached release metadata for public consumers.

Pricing and enabled support contact fields are read from existing platform configuration and cached briefly. Windows release assets are read from stable GitHub Releases at [SallifanNyagaka/retivox-releases](https://github.com/SallifanNyagaka/retivox-releases/releases). `RETIVOX_PUBLIC_RELEASE_REPOSITORY` may override that official source; when unset, the code uses the repository above. Release metadata and the static downloads page revalidate every 10 minutes; the public API adds at most 3 minutes of CDN caching/stale serving, keeping the expected freshness window under 15 minutes without disabling cache. Configure the override on Vercel and at native build time only if the official repository changes. Set `NEXT_PUBLIC_SITE_URL` after a future domain change. `NEXT_PUBLIC_GOOGLE_PLAY_URL` may override the official Retivox Play listing URL when the listing changes.

After publishing a stable release, verify both `/api/public/releases` and `/downloads` on `https://retivox.vercel.app`; both must expose the same stable tag and the API's HTTPS installer/checksum assets. The release API is the metadata source; the HTML downloads page is prerendered and relies on its 10-minute revalidation, so a `200` response alone does not prove that the rendered version has refreshed.

## Windows x64

1. Set `apps/flutter/pubspec.yaml` version as `major.minor.patch+monotonicBuildNumber`.
2. Keep `apps/flutter/.env` limited to public client config: Supabase project URL, publishable/anon key and optional Retivox web API URL. Never put a service-role key, provider secret or GitHub token in a native build.
3. Run `apps/flutter/build_windows_installer.ps1`. It builds the release bundle, packages it with NSIS to `apps/flutter/dist/windows/retivox-windows-x64-{version}-setup.exe`, and writes a SHA-256 sidecar.
4. The installer uses the existing `%LOCALAPPDATA%\Retivox` install path, does not request administrator rights, and does not package or remove `.env` or application data. It does not force-close a running app; close Retivox before upgrading. Verify the artifact and install/upgrade on a clean test profile before public release.
5. Windows installers are unsigned unless a trusted Authenticode certificate is configured. SHA-256 detects accidental corruption but does not prove publisher identity.
6. Use the NSIS build for commercial distribution. Older Inno Setup artifacts are historical builds.
7. Create a stable GitHub Release tag matching the app version (for example `v0.1.0`) and attach exactly `retivox-windows-x64-{version}-setup.exe` plus its `.sha256` file. Use drafts/prereleases for testing; the website/updater ignores those.

Latest verified publication:

- Stable Windows release: <https://github.com/SallifanNyagaka/retivox-releases/releases/tag/v0.1.4>
- Installer: `retivox-windows-x64-0.1.4-setup.exe`
- Installer SHA-256: `F9A2321342A2257A687BA241744ADC6D6A9341D6CA5848EFAF89DE49C6EAFB6D`
- Source commit: `0599e254258043d172efbe39fa41874ac8a52217`
- Installed and launched from `%LOCALAPPDATA%\Retivox`; version verified as `0.1.4+2009`. Existing application data was preserved.
- Installer signature: unsigned

The Windows client checks the public GitHub Releases API asynchronously at startup and at most every 24 hours, with a manual Settings check. It caches the last result, compares semantic versions, ignores pre-releases and validates that the x64 installer URL belongs to the configured repository. It opens the official release download in the browser; it does not download, execute or silently install updates. Close the app before applying an update so an active sale is not interrupted.

## Android / Google Play

- Keep package ID `com.retivox.retivox_client`; bump version code monotonically for every Play submission.
- Build a signed AAB with `apps/flutter/build_mobile.ps1 -Distribution play -Target appbundle`. It requires the existing upload key values in ignored local `apps/flutter/android/key.properties`. Never commit that file or a keystore. If the original Play upload key is unavailable, stop and recover it through Play Console; do not create an unrelated key.
- First-upload signing identity: protected outside-source JKS at `C:\Users\ADMIN\.retivox-release\retivox-upload.jks`. The matching ignored `apps/flutter/android/key.properties` is excluded from Git. Back up the JKS and both password values separately from source control.
- Secure backup: keep two encrypted copies on separate offline media/locations. Store the keystore passphrase, key passphrase and alias (`retivox-upload`) in a password manager, separate from the encrypted key copies; do not email, commit, or place the plaintext `key.properties` beside a backup. Compare SHA-256 file hashes after each copy and verify the restored certificate using `keytool` before relying on a backup. The existing AAB signer matches this keystore; its certificate SHA-256 is `FD:2A:C1:3A:2F:CE:56:BC:88:6D:2E:50:A4:EF:15:6B:2B:F9:EF:F7:1F:E5:6C:86:67:76:B8:12:39:97:07:2C`. Confirm Play Console has this upload certificate registered before upload.
- Verified Play AAB: `apps/flutter/build/app/outputs/bundle/release/app-release.aab`
- AAB size: 77,285,375 bytes
- AAB SHA-256: `9C1B54AE5B322BFC8D07D2C7C5B7AEAB7F4BBA60004147ED20C928528F2E3189`
- AAB version: `0.1.2+2007`, target SDK `36`
- Branded Play AAB: `apps/flutter/build/app/outputs/bundle/release/app-release.aab`
- Branded AAB size: 77,487,047 bytes
- Branded AAB SHA-256: `8B6F18897CB481182B4FD0EF18915C9DF8779AC98E71C0890E1F2BC202A454FC`
- Branded AAB version: `0.1.3+2008`, target SDK `36`
- Latest signed Play AAB (built locally; not submitted): `apps/flutter/build/app/outputs/bundle/release/app-release.aab`
- AAB version: `0.1.4+2009`, target SDK `36`
- AAB SHA-256: `A2E9ADBE32DF5CDE0047B3676CDDF7ED1B5314CC72542976F32E9AAEC60CC36E`
- Upload certificate SHA-256: `FD:2A:C1:3A:2F:CE:56:BC:88:6D:2E:50:A4:EF:15:6B:2B:F9:EF:F7:1F:E5:6C:86:67:76:B8:12:39:97:07:2C` (unchanged)
- Google Play reviewer: instruction name `Retivox Demo Business Owner`; email `dosantechs@gmail.com`; business `Retivox Demo Store`; owner role; normal web sign-in verified. Password: `C:\Users\ADMIN\.retivox-release\retivox-reviewer-credentials.txt`; do not copy it into Git or public documentation.
- Play distribution target API is 36. The Play-only compile flag creates an access-only subscription screen and removes subscription purchase actions, while retaining customer checkout for physical goods/services. Android login keeps the existing account-registration handoff. No external subscription purchase flow or Google Play Billing is implemented.
- Google Play App Signing should hold the app signing key; the local protected key is only the upload key. Existing debug-signed local APKs cannot establish this identity.
- The Android release APK may be built for controlled local testing, but Play publication requires the signed AAB and completed policy/reviewer materials.

## Play listing readiness

Draft copy, evidence-based Data safety proposal, captured phone screenshots and unresolved owner confirmations are in `docs/google-play-release.md`. The seven additional screenshots in `docs/google-play-assets/screenshots/` were captured from the installed Android 0.1.3+2008 app using synthetic demo data. Do not submit the draft Data safety answers until the owner confirms processor contracts, retention, business/customer data handling and the final legal contact. Account deletion must remain accessible in-app for supported accounts and via the public `/account-deletion` request page.

## Vercel dependencies and future domain

Flutter clients still depend on Vercel-hosted Retivox APIs for session/profile, sales, business payment, account lifecycle and other web API operations, in addition to Supabase directly. The deployed web API URL remains `https://retivox.vercel.app` by default. A future domain transition must preserve this API host until existing clients can be migrated compatibly.

Before adding a domain: configure it on the existing Vercel project; set `NEXT_PUBLIC_SITE_URL`; update Supabase Auth redirect allowlists; verify M-Pesa and other provider callbacks; update published privacy, terms, deletion and support URLs; update `RETIVOX_WEB_API_URL` in native release configuration; verify app links/deep links; update PWA manifest/service worker only after preserving the old origin's offline records; then update Play listing and GitHub release links. Keep the old origin available during transition and do not redirect an installed PWA until pending local transactions have synced.

## Release checks

- Review [REGRESSION_REGISTER.md](../REGRESSION_REGISTER.md). Use the approved integrated Git commit and a clean tracked checkout for all release builds. Both native release scripts include the lifecycle define and embed version, build number, commit, UTC build date and channel in Settings.
- Compare Settings provenance and the running executable path with the intended release. Record the production Vercel Git SHA, native signing status, paths and SHA-256 hashes in the release notes or artifact manifest. A successful preview build does not verify the production hostname.
- Run `node scripts/check-public-release.mjs https://retivox.vercel.app` after deploying, then verify desktop and mobile layout, configured pricing and support contacts and the installed PWA in a browser.

- Use only synthetic accounts/businesses and synthetic screenshot data.
- Check public routes, authenticated web login, PWA start/offline behavior, pricing/contact publication, account deletion, and platform release metadata.
- Scan release files for secrets; inspect the final Windows bundle and signed Android bundle. Public Supabase publishable keys are expected; service-role/provider/signing secrets are not.
- Do not apply a migration for this website/distribution work; none is required.
- Vercel Hobby is retained for development/non-commercial testing. Confirm hosting plan suitability before commercial operations; no plan upgrade or new hosting project is part of this release.
- Publishing to Google Play requires explicit confirmation and completed owner/policy review.
