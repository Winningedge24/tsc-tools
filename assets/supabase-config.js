/* Public Supabase config for the trading journal.
   The anon / publishable key is meant for the browser.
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
    SUPABASE_URL: "https://uerrtweedpjnputjvjub.supabase.co",
    SUPABASE_ANON_KEY: "sb_publishable_csq1SxaSJ4D1Aya1sN9YSA_Yp0tJmGP"
  };
});
