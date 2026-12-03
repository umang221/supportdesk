/**
 * Validates the `?next=` destination the login pages receive from proxy.js,
 * so a login link can never be turned into an open redirect. Pure string
 * logic — safe to use from Server Components and to unit-test.
 *
 * Returns a same-origin, root-relative path (plus query) inside the area the
 * given login serves, or the area's default landing page for anything else.
 * The returned value is rebuilt from a parsed URL, never the raw input, so
 * dot-segments (/tickets/../x, /tickets/%2e%2e/x) are already resolved.
 */
import {
  STAFF_PROTECTED_PREFIXES,
  PORTAL_PREFIX,
  PORTAL_PUBLIC_PATHS,
  MAX_REDIRECT_LENGTH,
  isPathWithin,
} from "@/lib/auth/route-access";

const DEFAULT_DESTINATION = { staff: "/tickets", customer: "/portal" };

// Parsing base. Anything that resolves to a different origin was trying to
// leave the site (//evil.com, /\evil.com, https://..., javascript:, ...).
const PARSE_BASE = "http://redirect-check.invalid";

// Control characters (CR/LF/TAB/NUL/...) and backslashes: parsers disagree
// about these, which is exactly what open-redirect payloads exploit.
const FORBIDDEN_CHARACTERS = /[\u0000-\u001f\u007f\\]/;

function isAllowedPath(pathname, kind) {
  if (kind === "customer") {
    if (!isPathWithin(pathname, PORTAL_PREFIX)) return false;
    // After signing in, landing back on a signed-out portal page would be pointless.
    return !PORTAL_PUBLIC_PATHS.includes(pathname.replace(/\/+$/, "") || "/");
  }
  return STAFF_PROTECTED_PREFIXES.some((prefix) => isPathWithin(pathname, prefix));
}

/**
 * @param {unknown} rawNext  the raw `next` search param (string, array, undefined, ...)
 * @param {"staff" | "customer"} kind  which login is asking
 * @returns {string} a safe local destination, or the default landing page
 */
export function getSafeRedirect(rawNext, kind) {
  const fallback = DEFAULT_DESTINATION[kind] ?? DEFAULT_DESTINATION.staff;

  const value = Array.isArray(rawNext) ? rawNext[0] : rawNext;
  if (typeof value !== "string" || value.length === 0 || value.length > MAX_REDIRECT_LENGTH) return fallback;

  // Must be a root-relative path: one leading slash, not a protocol-relative "//host".
  if (!value.startsWith("/") || value.startsWith("//")) return fallback;
  if (FORBIDDEN_CHARACTERS.test(value)) return fallback;

  let url;
  try {
    url = new URL(value, PARSE_BASE);
  } catch {
    return fallback;
  }
  if (url.origin !== PARSE_BASE) return fallback;
  if (!isAllowedPath(url.pathname, kind)) return fallback;

  // Fragments are never sent to the server; query strings (e.g. ?ticket=ID) are kept.
  return `${url.pathname}${url.search}`;
}
