import { createClient } from "@supabase/supabase-js";

// Paste your Supabase Project URL below (base URL without /rest/v1/)
export const SUPABASE_URL = "https://qmgewvlufdezdtcmvudj.supabase.co";

// Paste your Supabase public key below
export const SUPABASE_PUBLIC_KEY = "sb_publishable_IUM8aHgeC1vEC2icBp5S0Q_oQMoErDH";

const cleanUrl = SUPABASE_URL.replace(/\/rest\/v1\/?$/, "");

// Capture callback URL state synchronously BEFORE Supabase GoTrueClient._initialize() clears window.location.hash
export const INITIAL_OAUTH_URL_FLAGS = (() => {
  if (typeof window === "undefined") {
    return {
      hasAuthCallback: false,
      errorMessage: null,
    };
  }
  const href = window.location.href;
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const errorDesc =
    searchParams.get("error_description") ||
    hashParams.get("error_description") ||
    searchParams.get("error") ||
    hashParams.get("error");
  let errorMessage = null;
  if (errorDesc) {
    try {
      errorMessage = decodeURIComponent(errorDesc.replace(/\+/g, " "));
    } catch {
      errorMessage = errorDesc;
    }
  }
  const hasAuthCallback =
    href.includes("access_token=") ||
    searchParams.has("code") ||
    Boolean(errorMessage);

  return {
    hasAuthCallback,
    errorMessage,
  };
})();

// Export one Supabase client
export const supabase = createClient(cleanUrl, SUPABASE_PUBLIC_KEY, {
  auth: {
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
});
