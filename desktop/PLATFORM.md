# TSC Tools Desktop — platform shell

The desktop app now opens the hosted TSC Tools dashboard in an isolated Electron session. It reuses the live site (including its sign-in and cloud features) rather than copying the entire website into the installer. Native Workspace menus offer dashboard, journal, academy, backtesting and games shortcuts, a futures data manager, and offline replay. Window geometry is saved locally. The native data manager is also reachable from the existing Create session > Databento panel.

**Important:** this is a desktop integration preview, not a verified release. Online functionality still requires internet and the existing website's services. Discord sign-in, sync, all navigation paths, the native data button, and Windows/macOS installers need live smoke testing. The data manager opens an isolated local backtester; it does not automatically create a synced session in the hosted backtester. CSV import and existing web functionality are unchanged. Native Databento credentials and downloaded files remain outside the hosted website.

Run `npm ci` and `npm start` inside desktop/. Use the desktop installer workflow for unsigned test builds.
