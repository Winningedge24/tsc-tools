# TSC Tools Desktop — Databento activation

A separate Electron application for Windows and macOS. The existing website and mobile browser app are not part of this change. The desktop launcher opens a bundled, offline copy of the existing TSC replay backtester, including its chart/replay engine and CSV parser. No TSC proxy or Supabase credential upload is used by the desktop connection.

## Install and run (development)

From the repository root on Windows or macOS, install Node.js 24 LTS and Git, then:

```sh
cd desktop
npm ci
npm test
npm run check
npm start
```

Dependencies are locked in package-lock.json: Electron, Electron Builder, and @napi-rs/keyring (native Windows Credential Manager / macOS Keychain). No keytar, Python, server, or browser extension is required. If macOS prompts for Keychain access, review the prompt and allow it for your own trusted app. Linux is not a supported target for native key storage in this version.

## Build installers

On Windows:

```sh
cd desktop
npm ci
npm run dist:win
```

On macOS:

```sh
cd desktop
npm ci
npm run dist:mac
```

Installers are generated under desktop/dist. Build on each target OS for release. Code signing (Windows) and Apple Developer ID signing/notarization (macOS) are separate release steps; do not distribute unsigned builds as production-ready. No signing secrets are included.

## User flow

1. Open TSC Tools Desktop and select **Activate Futures Data**. The provider's own website opens inside a child window with a separate local instruction bar.
2. Sign up or log in. Handle email verification and any billing requirements on Databento. Use the system-browser fallback if an identity provider or payment flow doesn't support embedded browsers.
3. Open API keys and copy your dedicated personal key (e.g. name it TSC Tools Desktop). Select **Paste & Connect** in the instruction bar, or paste in the masked field and connect. There is no DOM scraping, credential capture script or continuous clipboard listener.
4. The main process validates the key using the Databento historical metadata endpoint, writes it to the OS credential store, closes the popup, and updates the launcher. It automatically checks an initial cost estimate, but does not make a billable data request until confirmed.
5. Choose a CME futures symbol and UTC date range (up to 366 calendar days per request), get an estimate, then accept the native download confirmation. The actual provider charge can differ from the estimate. The existing replay session creation form opens with the downloaded file already imported; review the symbol and create the session.
6. Subsequent exact same-range requests using the same saved key reuse a validated local cache. You can open the offline backtester without Databento to use existing sessions, manually import CSV files, and use the original replay tools.

Disconnect removes the saved credential, not your downloaded data or replay sessions. To rotate your key, revoke/delete the old key directly in the Databento portal and connect a new one. A new key gets its own cache namespace, even for the same provider account. Account credits are not read or tracked by this app. The provider determines credit eligibility, expiration, costs and access.

## Architecture and security boundaries

- Main process: direct HTTPS requests to hist.databento.com with HTTP Basic auth, no redirects, bounded responses and timeouts, no provider response bodies returned as errors and no secret logging. A single-use estimate and native confirmation precede any streaming range purchase. There are no automatic billable retries.
- Credential storage: @napi-rs/keyring stores the personal key under com.tsc.tools.desktop.databento / personal-api-key. No plaintext credential files, localStorage, analytics, or TSC server. The user must consciously copy and paste the key. Clipboard is read once only after clicking the explicit Paste & Connect button. App startup revalidates the stored credential; network errors don't silently delete it.
- Portal: isolated persistent WebContentsView partition, sandboxed, context-isolated, no Node access, no preload, blocked arbitrary windows and top-level navigation restricted to known provider/auth/billing hosts. The instruction bar observes only the navigation host and portal path to show progress. It never reads the provider DOM, login forms, cookies, billing fields, or credit card data.
- Offline replay: a separate persistent partition serves bundled backtest, assets and journal scripts from a standard secure local custom scheme. HTTP(S), WebSocket and other nonlocal requests are denied; cloud syncing and the existing web Databento proxy are therefore disabled in this window. A one-time data-only IPC handoff supplies a CSV File to the existing import control, never the key. Remote content has no IPC access. Other web sections and cloud sign-in are not part of this desktop release.
- Cache: local, account-key-specific folders using a one-way digest rather than a credential, request hash, checksum, and atomic temp-file rename. No network sharing or upload. Requests are bounded to 90 MiB; no partial response is cached. Check provider usage before repeating an interrupted download.
- By using this integration users remain responsible for their own Databento account, provider terms and exchange restrictions. The desktop code is designed for individual local BYOK use; do not advertise guaranteed credits or guaranteed licensing compliance until Databento confirms this distribution model in writing.

Provider documentation: [Quickstart](https://databento.com/docs/quickstart), [API keys](https://databento.com/docs/portal/api-keys), [Historical cost estimate](https://databento.com/docs/api-historical/metadata/metadata-get-cost), [pricing](https://databento.com/pricing).

## Verification

`npm test` runs offline mocked HTTP/credential tests and uses the actual existing backtest CSV parser. `npm run check` checks the main process, preload and UI syntax. Before shipping, test on real Windows and macOS with a personally authorized test account: startup with/without credential; signup and email verification; billing redirect; explicit copy/paste; wrong/revoked key; disconnect; cost estimate/confirmation; cancellation; cache reuse; app restart; local replay CSV handoff and offline persistence. No live key is needed for the unit suite. Installers, native credential access and the real provider workflow need OS-specific acceptance tests.
