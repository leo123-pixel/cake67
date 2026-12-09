export const MARKETING_CONSENT_KEY = "cake67.marketing-consent.v2";

export function readMarketingConsent(): "accepted" | "rejected" | null {
  try {
    const value = localStorage.getItem(MARKETING_CONSENT_KEY);
    if (value === "accepted" || value === "rejected") return value;
    return localStorage.getItem("cake67.marketing-consent.v1") === "rejected" ? "rejected" : null;
  } catch {
    return null;
  }
}
