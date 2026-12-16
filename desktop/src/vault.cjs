'use strict';

// Native Windows Credential Manager / macOS Keychain, not renderer storage.
// A dedicated key named "TSC Tools Desktop" is recommended in the portal.
const { Entry } = require('@napi-rs/keyring');
const { DataError } = require('./databento.cjs');

function makeVault() {
  function entry() {
    if (process.platform !== 'win32' && process.platform !== 'darwin') {
      throw new DataError('Native credential storage is supported on Windows and macOS.', 'VAULT');
    }
    return new Entry('com.tsc.tools.desktop.databento', 'personal-api-key');
  }
  function wrap(action) {
    try { return action(entry()); }
    catch { throw new DataError('Could not access the OS credential store. Unlock it and try again.', 'VAULT'); }
  }
  return {
    read: () => wrap(e => e.getPassword() || null),
    write: key => wrap(e => e.setPassword(key)),
    remove: () => wrap(e => { if (e.getPassword()) e.deletePassword(); })
  };
}
module.exports = { makeVault };
