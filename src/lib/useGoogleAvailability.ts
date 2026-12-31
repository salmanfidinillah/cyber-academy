import { useEffect, useState } from "react";
import config from "../../firebase-applet-config.json";

// Firebase rejects popup sign-in until the new hostname is authorized.
// Re-check on each visit so a Firebase Console change needs no redeploy.
export function useGoogleAvailability() {
  const host = globalThis.location?.hostname || "";
  const preview = host.endsWith(".workers.dev");
  const [available, setAvailable] = useState(!preview);
  useEffect(() => {
    if (!preview) return;
    const controller = new AbortController();
    const key = (import.meta as any).env?.VITE_FIREBASE_API_KEY || config.apiKey;
    fetch("https://identitytoolkit.googleapis.com/v1/projects?key=" + encodeURIComponent(key), {
      signal: controller.signal,
    }).then(res => res.ok ? res.json() : null)
      .then(data => setAvailable(data?.authorizedDomains?.includes(host) === true))
      .catch(() => {});
    return () => controller.abort();
  }, [host, preview]);
  return available;
}
