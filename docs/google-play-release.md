# Google Play preparation draft (not a submission)

**Application name:** Retivox
**Short description:** Manage sales, stock, expenses and profits, online or offline.
**Category:** Business
**Privacy policy:** https://retivox.vercel.app/privacy
**Account deletion:** https://retivox.vercel.app/account-deletion
**Support:** dynamically configured in Retivox platform settings; publish a working support email before submission.

## Full description draft

Retivox helps businesses record point-of-sale transactions, manage products and stock, review expenses and business performance, and work across authorized staff and branches. Selected workflows can continue offline using device-local data and synchronize when a backend connection is available. Available features depend on the business plan, account role and configuration.

Use Retivox to:

- Record sales and review transaction history.
- Manage products, stock deliveries, adjustments and transfers.
- Search products or scan supported barcodes.
- Track expenses, customer balances and business performance.
- Coordinate business owners, administrators, employees and branches.
- Continue supported work offline and review pending synchronization.
- Configure customer payment methods for eligible physical-goods or services sales.

A Retivox account and internet access are needed for account registration, cloud synchronization, provider payments and server-backed administration. Local offline availability is limited to data already saved on the device. Offline electronic payments are not represented as provider-confirmed. This Google Play edition provides access to existing Retivox entitlements; subscription purchases and upgrades are not offered in this app.

## Release notes draft

- Access your existing Retivox business account.
- Record supported sales and manage products and stock.
- Review business activity and synchronization status.
- Use saved data for supported offline workflows.

## Listing assets and declarations

- App icon: `docs/google-play-assets/retivox-icon-512.png` (512×512 PNG).
- Feature graphic: `docs/google-play-assets/retivox-feature-graphic.png` (1024×500 PNG).
- Genuine phone screenshots, captured from the installed Android 0.1.3+2008 app using synthetic Retivox Demo Store data:
  - `docs/google-play-assets/screenshots/retivox-0.1.3-dashboard.png`
  - `docs/google-play-assets/screenshots/retivox-0.1.3-pos.png`
  - `docs/google-play-assets/screenshots/retivox-0.1.3-products.png`
  - `docs/google-play-assets/screenshots/retivox-0.1.3-inventory.png`
  - `docs/google-play-assets/screenshots/retivox-0.1.3-sales.png`
  - `docs/google-play-assets/screenshots/retivox-0.1.3-expenses.png`
  - `docs/google-play-assets/screenshots/retivox-0.1.3-reports.png`
- Signed Android App Bundle: `apps/flutter/build/app/outputs/bundle/release/app-release.aab`, version `0.1.4+2009`, SHA-256 `A2E9ADBE32DF5CDE0047B3676CDDF7ED1B5314CC72542976F32E9AAEC60CC36E`. Its upload certificate SHA-256 remains `FD:2A:C1:3A:2F:CE:56:BC:88:6D:2E:50:A4:EF:15:6B:2B:F9:EF:F7:1F:E5:6C:86:67:76:B8:12:39:97:07:2C`; this AAB has not been submitted to Google Play.
- Support email and phone currently displayed publicly: `dosantechs@gmail.com` and `+254115157312`. The legal service operator and postal address remain unconfirmed.
- App access, content rating, intended audience, ads declaration and reviewer instructions still require the owner to complete the Play Console listing. Do not submit this draft.
- App access: use the existing Retivox Demo Store reviewer account only; do not create another reviewer account. The reviewer lifetime subscription is owner-managed.
- Content rating: likely business/productivity utility with no user-generated public content or age-restricted content, but owner must complete the official questionnaire.
- Ads: declare no ads only after confirming no ad SDK or ad delivery exists in the signed release artifact.
- Target audience: do not designate children; select the actual intended business-user audience in Play Console.
- Permissions: INTERNET is required for backend operations; CAMERA supports barcode scanning. Verify final manifest and explain the camera permission in the listing/review notes. Do not request package install permissions.

## Data safety draft (evidence-based; not submitted)

The following is the proposed Play Console response for the existing Play-configured AAB, based on the Android manifest, Flutter dependencies and app data paths. The owner must confirm processor contracts, provider settings and retention declarations before submitting.

### Top-level answers

- **Does the app collect or share user data?** Yes. It transmits account and business data to Retivox backend services.
- **Is collected data encrypted in transit?** Yes for the production HTTPS Supabase and Retivox web API connections. Camera frames used for barcode recognition stay on-device.
- **Can users request data deletion?** Yes: eligible owners have an in-app account-closure flow, and users can start an external request at `https://retivox.vercel.app/account-deletion`. Do not claim that all associated business records are deleted: current closure preserves business, financial, payment and audit history.
- **Is user data shared with third parties?** Proposed **No**, only if Supabase, Vercel and each enabled payment provider are contractually service providers processing data on Retivox's instructions. Google's Data safety guidance excludes that processing from “sharing.” If any provider uses data for its own purposes, answer **Yes** and enumerate the affected data types and recipients instead.
- **Ads / sale / tracking:** no ads, ad SDK, analytics SDK, or device/advertising-ID collection was found in the app dependencies, source or manifest. Do not mark locally processed barcode frames or locally written diagnostic logs as transmitted data.

### Data types to select

| Play Console category and type | Collect? | Required or optional | Proposed purpose | Evidence / qualification |
|---|---|---|---|---|
| **Personal info — Name** | Yes | Required for account profiles; user-entered customer names are optional | App functionality; account management | Authenticated account and business-user profiles, plus optional customer names. |
| **Personal info — Email address** | Yes | Required | App functionality; account management | Email/password authentication, account identity and support follow-up. |
| **Personal info — Phone number** | Yes | Optional | App functionality; account management; developer communications when support is requested | Optional account, staff, supplier and customer contact fields; payment workflows can use payer/customer phone details. |
| **Personal info — User IDs** | Yes | Required | App functionality; account management; fraud prevention, security and compliance | Supabase user IDs and business/branch-scoped member identifiers are used for authorization, synchronization and audit records. |
| **Financial info — Purchase history** | Yes | Optional (user-entered transaction records) | App functionality | Business transaction history records sold items, quantities, prices and payment status. |
| **Financial info — Other financial info** | Yes | Optional (user-entered finance/payment records) | App functionality; fraud prevention, security and compliance | Expenses, inventory costs/losses, balances, payment outcomes/references and business financial summaries. No card/bank credentials or provider PIN/OTP are requested by Retivox. |
| **Messages — Other in-app messages** | Yes | Optional | Developer communications | A signed-in user can voluntarily submit support-ticket subjects and free-text messages. |
| **App activity — Other actions** | Yes | Required for selected audited actions | App functionality; fraud prevention, security and compliance | Backend audit records capture selected business/account actions. This is not advertising or general screen-view tracking. |

Do **not** select contacts/address book, device location, audio, photos/videos, SMS/call history, installed-app inventory, device IDs, crash diagnostics, or files/documents based on the current native app. The manifest requests `INTERNET`, `CAMERA`, and `ACCESS_NETWORK_STATE`; the camera feature is optional hardware and is used by the barcode scanner. No storage, location, microphone, contacts, SMS, package-install or advertising-ID permission is declared. `PROCESS_TEXT` is an Android package-visibility query, not a user-data permission.

Evidence: `apps/flutter/pubspec.yaml` contains Supabase, HTTP, secure-storage, local database, barcode camera, PDF and printing libraries, and no Firebase/Crashlytics, analytics, ads or Play Billing SDK. Supabase Auth/database/RPC and the Retivox HTTPS API transmit records for synchronization, support and payment-related workflows. `OfflineAccountVault` encrypts cached profiles and payloads; offline sales store encrypted payloads; secure-storage holds authentication/offline secrets. The app writes error logs locally and does not automatically upload them. The Play build is access-only for Retivox subscriptions; customer physical-goods/service checkout remains.

Receipt PDFs are generated only after the user chooses the receipt-print action and are handed to Android's print UI (`Printing.layoutPdf`). The user may select a third-party print service; verify the user-initiated-transfer treatment and explain the choice if needed. Retivox does not automatically upload the generated PDF.

### Required owner verification before submitting

- Confirm in writing that every enabled backend/payment provider is a service provider processing only on Retivox's instructions; otherwise revise the sharing answer.
- Confirm each category and purpose against production Supabase tables/RPCs, configured M-Pesa/Pesapal flows and any server-side logs or backups. The mobile SDK review cannot establish server-side telemetry or provider retention.
- Select the data-deletion request option only after the external request channel is actively monitored and the app's retained business records have a legally approved retention schedule and disclosed deletion/exception handling.
- The current policy does not promise a purge or anonymization period. No declaration of a fixed deletion window is supported by the implementation.

## Payment policy handling

Play-distributed app removes Retivox software-subscription purchase/upgrade controls and external subscription purchase directions. Existing customer entitlement is displayed as access-only. Customer checkout for physical products/services remains available. The app does not include Google Play Billing. Recheck the current Play payments policy and the final binaries/links before submission.

## Owner confirmations required

- Confirm the legal operator's registered name, entity type, registration jurisdiction, postal/service address, privacy contact and whether Retivox is controller, processor or both for each data flow.
- Confirm that the published support email (`dosantechs@gmail.com`), phone (`+254115157312`), WhatsApp number and stated support hours are controlled, monitored and suitable for account/deletion requests.
- Approve the final privacy policy's legal bases, data-subject rights and contact route, international processing/transfer disclosure, service-provider list and security/breach contact.
- Set a retention and deletion schedule by category for accounts, business/customer data, transactions and receipts, inventory, customer balances, expenses, subscriptions/payments, audit/support records, server logs, backups and offline device caches. Decide lawful exceptions, anonymization/purge timing and how closure affects records for other owners.
- Finalize terms on governing law and venue, dispute handling, cancellation/renewal, refunds, payment reversals, service levels/availability, warranty/liability, setup services and acceptable use.
- Confirm each Data safety category, required/optional setting and purpose against production backend/provider behavior and processor contracts. The service-provider basis for the proposed “not shared” answer must be verified.
- Confirm the account-deletion contact process is monitored, identity verification is defined, requests have a handling timeline and retained records are disclosed consistently with the approved retention schedule.
- Compare the Play Console upload-key certificate with SHA-256 `FD:2A:C1:3A:2F:CE:56:BC:88:6D:2E:50:A4:EF:15:6B:2B:F9:EF:F7:1F:E5:6C:86:67:76:B8:12:39:97:07:2C`; never use debug signing for Play.
- Verify the existing reviewer access and the lifetime entitlement before listing access instructions; do not create another reviewer account.
- Confirm the custom listing category, age/content rating, target audience and advertisements declaration in Play Console.
- Do not click Submit for review until the owner explicitly approves publication.
