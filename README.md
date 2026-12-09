# Mestizo Inventory

Mestizo Inventory is a mobile-first stock-counting PWA for restaurants. It uses Firebase email/password Authentication, Cloud Firestore and Firebase Hosting. The browser app has no application server or paid backend dependency.

## Development

Use the `inventory-development` branch. The project requires Node.js 22.12 or newer, npm, and a JDK supported by the Firebase Emulator Suite. The browser smoke test uses Chromium.

```sh
git switch inventory-development
git branch --show-current
npm ci
npm run build
```

For emulator development, run these commands in separate terminals.

```sh
npx firebase emulators:start --project demo-mestizo-inventory --only auth,firestore
VITE_USE_EMULATORS=true npm run dev -- --host 127.0.0.1
```

The demo project ID keeps the application on emulators. Enable email/password test users through the Auth emulator, then add their UID to the appropriate Firestore roles as described below. The browser smoke test creates its own demo users and sample restaurant.

## Tests

Run the Auth and Firestore emulator suite.

```sh
npm run test:rules
```

For running emulators, the same suite can be run directly. It clears the demo Firestore database before each test, so use a separate emulator from any development data you want to retain.

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 node --test tests/*.test.js
```

Run the Chromium smoke test against a production-mode build with emulator connections. Use separate terminals for the preview server and the test.

```sh
VITE_USE_EMULATORS=true npm run build -- --outDir dist-emulator
npm exec -- vite preview --host 127.0.0.1 --port 4173 --strictPort --outDir dist-emulator
```

```sh
FIRESTORE_EMULATOR_HOST=127.0.0.1:8089 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 CHROMIUM_PATH=/usr/bin/chromium node tests/browser-smoke.js
```

The rules suite checks authentication, role escalation, restaurant isolation, previous and starting quantity privacy, competing claims, concurrent counts, offline changes, audit records, recounts, approval and finalisation. The smoke test uses employee and manager browser sessions, exercises the app at phone and desktop widths, and reloads the installed app shell while the employee is offline. Real cameras and external lookup and OCR services should also be checked on the phones used at the restaurant.

The Firebase CLI downloads its official emulator from `storage.googleapis.com` if it is absent from the local cache. In a restricted environment, use the allowed Google Cloud CLI `cloud-firestore-emulator` component as an alternative, verify the published component checksum, start it with `--project_id demo-mestizo-inventory --port 8089 --rules firestore.rules`, and start Auth separately with the Firebase CLI. Google Cloud CLI Firestore emulator 1.23 requires Java 25.

## Set up Mestizo Camden

1. Confirm the target project is `mestizo-inventory`, the plan is Spark, the Firestore database is `(default)` in `europe-west2`, and email/password sign-in is enabled. The location of an existing Firestore database cannot be changed in place.
2. In the Firebase Console, copy the Web App settings into a local `.env.local` based on `.env.example`. These settings are the public browser configuration. Keep passwords, service-account keys, and Firebase CLI credentials out of the repository.
3. In Firebase Authentication, find the UID of the existing administrator. Using a privileged Firebase console account, create `admins/<UID>` with a field such as `enabled: true`. The presence of the document grants the administrator role and deleting it revokes that role.
4. Sign in as the administrator, add the restaurant **Mestizo Camden**, then create its departments and inventory sections. Create email/password staff accounts in Firebase Authentication and grant their restaurant access in **Restaurant setup → Staff access** using their Firebase UIDs. Repeat for additional restaurants.
5. Add products or import an inventory file. Create the monthly session when the catalogue and sections are ready. Starting a month freezes the products, displayed thumbnails, and starting quantities for that month's count.

### Camden kitchen and bar inventory (private import)

Sign in with the existing administrator, then select **Import Camden kitchen & bar** and choose the privately delivered `Mestizo_Camden_Inventory_Import.json`. The importer creates or reuses Mestizo Camden, creates Bar Inventory and Kitchen Inventory, preserves item photographs, names, source date, categories, notes and starting counts in Firestore, and deletes unrelated catalogue products, baselines, departments and sections only after the replacement import succeeds. The action requires a global administrator, confirmation and no open Camden stock count. Prior finalised sessions and audit history are retained. It does not create a fake previous count or populate future counts. The import file must never be committed to this public repository. Verify the imported catalogue before starting a new monthly session. The original workbooks remain the authoritative sources.

### Catalogue and imports

Use CSV or the first worksheet of an `.xlsx` file. The header names are `name,category,unit,location,barcode,section,quantity`. Name, category and unit are required. Set a section on each row or pick a default section in the import dialog. Format barcodes as text in Excel to preserve leading zeroes. A blank starting quantity is unknown and numeric zero is a known zero. Rows match existing items by section and barcode or by section and name for items without barcodes. Retrying a partially interrupted import with the same file uses these matches. If the same drink is stocked in two sections, create one catalogue entry for each count location.

The former prototype catalogue has been removed from the active source tree. Use only the supplied Camden inventory package for the initial Bar and Kitchen catalogue. No inventory quantities, notes or product photographs are stored in this public repository.

The scanner uses ZXing with manual barcode entry as a fallback. Managers can look up a barcode using Open Food Facts and UPCitemdb, or suggest a name from a label photo using Tesseract in the browser. These optional tools depend on camera permissions, browser support, connectivity and provider availability. Barcode lookups send only the barcode to the provider, and label recognition processes the selected image in the browser.

## Counting and review

- Managers assign a section to a named employee or leave it available for self-claiming. One employee owns each section for a round. Multiple staff can count different sections at the same time.
- Employees sign in and open their section online before counting offline. A count autosaves when its quantity field is committed. A pending-sync indicator remains visible until Firestore acknowledges queued changes. Claiming, submitting, reviewing and approving require connectivity.
- Record an explicit `0` for zero stock. A product stays uncounted until a quantity is saved. A manager can compare the results with the most recent finalised month or with the frozen starting quantities if no month has been finalised.
- Submitted counts are locked for employees. Managers start a review, record a reason for corrections, request a clean recount if needed, and approve each section. The rules allow finalisation only after all required sections have been approved.
- Managers can download a monthly CSV or a JSON backup for their authorised restaurant. Backups include catalogue records, planned sections, count rounds, starting snapshots and activity. Store these exports securely because they contain historical quantities and staff identifiers.

### Firestore model and access

`admins/{uid}` holds global administrators. `users/{uid}` stores the language preference, and `users/{uid}/restaurants/{restaurantId}` holds scoped role grants. Restaurants contain a staff directory, departments, sections, products, private starting quantities, and an audit collection.

`restaurants/{restaurantId}/sessions/{YYYY-MM}` holds the monthly approval state. Each session contains immutable section plans, private starting snapshots and separate count documents for each product and recount round. Employee queries are scoped to available or assigned sections in open sessions. Only the assigned employee can read the current count round while it is active or awaiting review. Firestore rules deny employees access to earlier rounds, past months, starting values, the audit trail and manager catalogue data.

Rules require authenticated actor IDs, server timestamps and append-only audit events for count writes, section transitions and session opening and finalisation. A count includes the previous event ID as its revision. A concurrent or delayed write using a stale revision is rejected, and a write queued for a closed section or superseded round cannot overwrite the approved result.

Use a trusted browser profile for offline counting. Sign out after counts have synced on shared devices, close other tabs using the app, and clear site data manually if the browser cache cannot be cleared during sign-out.

## Hosting and cost

Production deployment requires explicit approval. Confirm the Firebase Web App values, existing account, Spark plan, database location and intended Hosting site before deploying. Review the Firestore rules tests on the release commit, then build with `VITE_USE_EMULATORS=false`. Deploy only the rules, indexes and Hosting configuration to the existing project.

```sh
npm ci
npm run test:rules
VITE_USE_EMULATORS=false npm run build
npx firebase deploy --project mestizo-inventory --only firestore:rules,firestore:indexes,hosting
```

Keep the project on Spark. The target is £0/month within Firebase's no-cost quotas. No Cloud Functions, Cloud Storage, billing account or paid scheduler is required. Firestore reads, writes and retained images consume free quota. Session creation supports up to 100 sections and 200 products per section, subject to Firestore document and request size limits. Photos count toward those limits. If Spark quotas are exhausted, affected features may become unavailable until their quotas reset or data usage is reduced.

## Deploy from the official Firebase Cloud Shell

Open the existing Firebase project in its console, launch Cloud Shell and clone this development branch. Run `bash scripts/deploy-cloud-shell.sh` to verify billing is disabled, the database location, SDK configuration, tests and production build before approving deployment. Run `python3 scripts/setup-existing-admin.py` to grant the existing Firebase Authentication user the app administrator role if missing. The script requires explicit confirmation, never creates an authentication user, and does not print credentials. Import the private Camden package once from Initial Camden catalogue setup. From then on use Catalogue to add/edit/delete items (removal is reversible and preserves history), and Start new monthly count to reuse the permanent catalogue. No monthly upload is required.

### Export inventory with photographs

Administrators and managers can download the entire active catalogue (both departments, independent of filters) from Catalogue, or a selected month from Reports. Export CSV includes image data URLs in the Photo column; spreadsheet applications may truncate long image data. Export CSV + photos (ZIP) is recommended: it contains inventory.csv and the actual JPEG files in photos/, referenced by the Photo column. Catalogue export includes original starting quantities and the most recent session counts where available, with the month and section status. Monthly report uses the frozen session photos and notes. The existing JSON backup includes historical rounds, archived items and audit data. These downloads contain private inventory and should be stored securely. No database or billing changes are needed for this feature.

### Catalogue persistence and refresh

The saved catalogue is read from the server when online. Managers land in Catalogue on new devices; the last restaurant and screen are remembered locally per user, not the inventory itself. A failed read shows a persistent error with the affected collection and a retry action. A missing section no longer hides the products that refer to it. Refresh inventory is read-only. No re-import or deletion is necessary to recover a display problem.

### Excel export with embedded photos

Export Excel downloads a self-contained .xlsx workbook with one sheet per inventory section, photo thumbnails beside each item, counts and all catalogue fields. Images use the original saved JPEG bytes; products without a saved photo are marked No photo. The workbook can be opened offline. CSV remains available for plain data; the ZIP button has been removed. No new Firebase service or dependency is required.

### Single production address

The official URL is https://mestizo-inventory.web.app/. UTM referral parameters are removed from the address bar without reloading. Hosting revalidates responses and the service worker fetches online navigations without using stale HTTP cache. Offline navigation remains available. The service worker can wait for old app tabs to close before activation; it never forces a reload during a stock count. All future releases target the same Firebase Hosting project and database.

### Two stock inventories per restaurant

Kitchenware & Glassware retains the original restaurant record and all existing catalogue data and history. An administrator can open F&B Stock and confirm creation of a separate ledger, stored at `restaurants/fb-{originalRestaurantId}` in the same Firestore database with `inventoryType: 'fb'`, `parentRestaurant`, and `venueName`. The user interface groups both ledgers under one venue selector. Creation is transactional and only seeds empty Food and Beverage departments/sections. The existing membership rules apply independently: grant staff access in Restaurant setup within the desired inventory; access is not automatically copied. Both ledgers support independent monthly sessions, assignments, approvals, catalogue import, CSV and embedded-photo Excel exports. Existing product records are never migrated, and Camden equipment replacement is blocked in F&B. No rules or billing changes are necessary. Product quantities use the existing decimal counting and editable units; no cost/valuation is invented. Close stale tabs after Hosting deployment.

### F&B drinks import

Use F&B Stock → Catalogue → Import CSV or Excel with the combined drinks CSV. The three drink sections are created if absent; existing records remain. Suppliers, cost prices, notes and source totals are retained; costs are private manager data and frozen in private monthly snapshots. Counts accept up to 300 products per section, subject to document size guards. Location exports remain combined, with one Excel worksheet per section. Blank quantities remain uncounted and zero costs are retained as supplied. Deploy Firestore rules as well as Hosting for the raised limit. Never import drinks into equipment.

### Duplicate drink records

F&B Catalogue → Check duplicates previews exact same-location copies and conflicts. Only identical records and baseline quantities are eligible; archive is reversible and history is retained. Finish open F&B counts first. Conflicting prices, quantities or edits are not automatically merged. New F&B CSV IDs are deterministic per section and product identity; resume uses transactions to skip concurrently created IDs. Existing equipment data is unchanged.

F&B Catalogue opens a single location at a time, with 30 products per page. Location tabs and total count use unique active stock identities per location; any additional duplicate documents remain explicitly reported for cleanup and valuations are hidden until duplicates are resolved. Exports still include all active location records.

### Reset drinks before master catalogue migration

Administrator only: F&B Stock → Restaurant setup → Reset drinks inventory. Download the scoped JSON backup, then type RESET DRINKS. The operation archives active records in the three drinks locations, preserving their baseline documents, existing history, staff and other inventories. It requires no open F&B session. Changed rows are skipped and reported. No permanent deletions or security-rule changes. Do not reimport the old location-specific catalogue after reset; a master-product importer is a separate migration.

### Clean master drinks catalogue (master-v1)
New F&B workspaces have stockModel master-v1. Import the master CSV, one product per row, with location-specific quantities, suppliers and prices in a locations map. There is exactly one products document per drink. UI and count session projections use separate virtual location IDs; no duplicate catalogue documents are written. Edits to name or photo are shared; quantity, supplier and cost are local. Import is insert-only and transactionally idempotent, skips existing master items. Legacy location CSV is not accepted in a master workspace. Food may be added manually. Existing equipment is unchanged. The master importer requires the freshly recreated F&B workspace and no open counts.

### Quick catalogue quantities
Managers can use −/+ on active catalogue cards to adjust the saved starting stock by one online, without opening Edit. A transaction reads the latest quantity and writes only the baseline or the master drink's selected location quantity, with an audit event. Unknown quantities remain blank unless the user deliberately adds one; quantities cannot go below zero or above the existing maximum. Existing monthly snapshots, item details, photos and original count dates are unchanged. The controls are disabled while an adjustment is saving.

Master importer v2 is the F&B import dialog even if the workspace was created by an old release. A compatible empty workspace is upgraded by the signed-in administrator, without deleting any data. Legacy drinks (including archived records), conflicting section identities and open counts block the import with an explicit reason. Import keeps the result visible and verifies active master product names using a server read. The equipment importer is unchanged.

Catalogue and count screens have separate name search and camera barcode lookup. The scanner accepts the first decoded barcode, closes the camera, clears name/category filters and displays exact saved barcode matches in the current location; UPC-A and zero-prefixed EAN-13 are treated equivalently. Manual barcode entry is available if camera access fails. Existing products without saved barcodes must be assigned one through Edit; scanning does not alter quantities. Master drinks share the saved barcode across locations.

Reports: browser invoice-image OCR with conservative catalogue-name hints (manager enters and checks quantities, units, prices, supplier and dates), PDF text paste or page image fallback, per-location par targets based on dated physical observations, supplier price comparisons with the preceding month, and an explicitly verified optional monthly GP estimate. No paid service is enabled. GP uses verified manual financial inputs, optionally prefilled from available approved count valuations and ledger totals, not estimated sales. New manager-only collections parLevels and monthlyGP are included in backups.

Supplier codes are registered in the product editor (supplier, code, description, counting units per pack). Invoice matching prioritises supplier + code, then barcode, saved description and name. Review supplier/location and choose counting units or supplier packs before entering invoice quantities and net prices; conversion preserves invoice line totals. Visual Scan is experimental browser-only colour/edge/shape similarity, with three suggested product identities and explicit confirmation. Use a plain background; similar glass sizes may be indistinguishable. No paid APIs or new data collections are used. Report photos open an enlarged preview; product names still open Edit.

## Automatic Hosting releases

Only pushes to `inventory-development` can release Hosting. The workflow installs locked dependencies, runs non-emulator unit tests, builds and deploys Hosting only. It never deploys Firestore rules or changes data. Configure the three repository secrets once from the working Cloud Shell checkout with `bash scripts/setup-hosting-deploy.sh` (requires authenticated GitHub CLI and Google Cloud IAM administration). The dedicated service account has Hosting Admin and API Keys Viewer roles only. Its key is transferred directly to a GitHub Actions secret, and the temporary file is removed. Never paste keys in chat or commit them. Revoke the service-account key when no longer needed. If database rules change, test and deploy them separately. The first workflow may fail before secrets are configured; the next branch push will trigger a new run.
