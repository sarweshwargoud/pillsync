// Read implicit email callbacks once, before React mounts. Never persist the
// recovery session or pass the URL fragment to the router.
let recoveryToken = null;

export function readAuthCallback() {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  if (!fragment.has("access_token") && !fragment.has("error_code")) return;
  const path = window.location.pathname;
  if (fragment.get("type") === "recovery" && fragment.has("access_token")) {
    recoveryToken = fragment.get("access_token");
    window.history.replaceState(null, "", "/reset-password");
    return;
  }
  const login = /^\/login\/(patient|caregiver|admin)$/.test(path) ? path : "/login";
  const status = fragment.has("error_code") ? "expired" : "confirmed";
  window.history.replaceState(null, "", login + "?verification=" + status);
}

export function getRecoveryToken() {
  return recoveryToken;
}

export function clearRecoveryToken() {
  recoveryToken = null;
}
