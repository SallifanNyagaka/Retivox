# Google Play preparation draft (not a submission)

**Proposed name:** Retivox: POS & Stock Manager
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

- App icon: use the existing branded launcher icon after verifying Play-required 512×512 PNG, RGB, no transparency and acceptable safe-zone. Current source assets must be checked/exported from the final app icon before upload.
- Feature graphic: prepare a 1024×500 PNG/JPEG using approved brand assets; do not imply unsupported features.
- Screenshots: capture actual Android release screens with synthetic data. Provide phone screenshots at Play Console's current accepted dimensions (minimum 2, maximum 8 phone screenshots; portrait or landscape, with no device frames required). Also capture tablet screenshots only if tablet support is claimed. Do not reuse mock interface illustrations as screenshots.
- Support email, service operator/legal entity and contact address: owner must confirm.
- Data safety: draft categories to verify from actual release behavior include account identifiers/contact details; business and employee profile data; customer-entered contact details; sales/financial/inventory records; support communications; device-local/offline data; and diagnostic/crash information only if collected. Verify every SDK, transport, deletion/retention behavior and whether each category is shared before answering the Play form. Do not submit these as final answers yet.
- Account deletion: verify the in-app Danger zone is present for eligible password-authenticated owners, and the public page has a configured support email/phone and identity-checked actual request process. Retained financial/business history and retention policy require the disclosed legal review.
- App access: provide Google reviewer with a synthetic standard owner and employee account, minimal data, and instructions for login/branch selection. Never provide platform administrator access or real customer data. The owner must create/revoke those accounts in a controlled review period.
- Content rating: likely business/productivity utility with no user-generated public content or age-restricted content, but owner must complete the official questionnaire.
- Ads: declare no ads only after confirming no ad SDK or ad delivery exists in the signed release artifact.
- Target audience: do not designate children; select the actual intended business-user audience in Play Console.
- Permissions: INTERNET is required for backend operations; CAMERA supports barcode scanning. Verify final manifest and explain the camera permission in the listing/review notes. Do not request package install permissions.

## Payment policy handling

Play-distributed app removes Retivox software-subscription purchase/upgrade controls and external subscription purchase directions. Existing customer entitlement is displayed as access-only. Customer checkout for physical products/services remains available. The app does not include Google Play Billing. Recheck the current Play payments policy and the final binaries/links before submission.

## Owner confirmations required

- Confirm legal service operator, support email/address and retention schedule.
- Review final privacy and terms; these pages currently disclose pending legal/operational decisions.
- Confirm every Data safety answer against the actual production SDK set, backend processors and retention/deletion behavior.
- Supply original Play upload signing key; never use debug signing for Play.
- Capture verified release screenshots and create the feature graphic from approved brand art.
- Create synthetic reviewer accounts and verify they can access the app without platform-admin privileges.
- Confirm the custom listing category, age/content rating, target audience and advertisements declaration in Play Console.
- Do not click Submit for review until the owner explicitly approves publication.
