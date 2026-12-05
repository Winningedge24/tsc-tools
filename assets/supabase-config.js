/* Public Supabase config for the trading journal.
   Paste the project URL and the anon (or publishable) key from
   Project Settings → API. Both values are public in the browser.
   Never put a service-role key or the Discord client secret here.
   Leave both strings empty to keep the journal local-only. */
(function (root, factory) {
  "use strict";
  var config = factory();
  if (typeof module === "object" && module.exports) module.exports = config;
  if (root && !root.TSC_SUPABASE) root.TSC_SUPABASE = config;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  return {
    SUPABASE_URL: "",
    SUPABASE_ANON_KEY: ""
  };
});
