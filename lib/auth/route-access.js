/**
 * Pure route-access rules for proxy.js. No framework, cookie-store, or
 * database imports — every function takes plain values and returns plain
 * values, so the rules can be unit-tested directly.
 *
 * This is an OPTIMISTIC gate, not authentication. The session token is an
 * opaque random string that only the database can validate, so "a plausible
 * token is present" proves nothing about the session. The real checks stay
 * where they were: requireUser / requireRole / requireCustomer in the
 * layouts and getCurrentUser / assertApiRole in the API routes. This gate
 * only sends visitors who have no plausible session at all to the right
 * login page before anything renders. It deliberately does NOT check roles
 * (the cookie carries none), and it never redirects away from a login page
 * (a stale cookie would otherwise loop between the proxy and the layout).
 */

/** Staff-only URL areas (the /admin role check itself stays in app/admin/layout.js). */
export const STAFF_PROTECTED_PREFIXES = ["/tickets", "/analytics", "/profile", "/admin"];

/** The customer portal lives under this prefix... */
export const PORTAL_PREFIX = "/portal";

/**
 * ...except these signed-out pages. Everything else under /portal is
 * protected by default, so a newly added portal page is safe automatically.
 */
export const PORTAL_PUBLIC_PATHS = [
  "/portal/login",
  "/portal/register",
  "/portal/forgot-password",
  "/portal/reset-password",
];

export const LOGIN_PATHS = { staff: "/login", customer: "/portal/login" };

/** Session tokens are crypto.randomBytes(32).toString("hex"): 64 lowercase hex chars. */
export const SESSION_TOKEN_PATTERN = /^[0-9a-f]{64}$/;

/** Longest `?next=` value we will build or accept. */
export const MAX_REDIRECT_LENGTH = 2048;

function trimTrailingSlashes(pathname) {
  const trimmed = pathname.replace(/\/+$/, "");
  return trimmed === "" ? "/" : trimmed;
}

/**
 * Next routes decode percent-encoding (so /%61dmin reaches /admin); compare
 * the decoded form too, so an encoded spelling can't slip past a prefix check.
 */
function decodeForComparison(pathname) {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return pathname;
  }
}

/** True when `pathname` is `prefix` itself or anything under it (boundary-safe: /ticketsX is not under /tickets). */
export function isPathWithin(pathname, prefix) {
  const path = trimTrailingSlashes(pathname);
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** Cheap format check only — does NOT mean the session is valid. */
export function isPlausibleSessionToken(value) {
  return typeof value === "string" && SESSION_TOKEN_PATTERN.test(value);
}

/**
 * Which session kind a path needs: "staff", "customer", or null for public
 * paths. Both the raw and the percent-decoded spelling are checked.
 */
export function getRequiredSession(pathname) {
  if (typeof pathname !== "string") return null;

  for (const candidate of [pathname, decodeForComparison(pathname)]) {
    if (STAFF_PROTECTED_PREFIXES.some((prefix) => isPathWithin(candidate, prefix))) return "staff";
    if (isPathWithin(candidate, PORTAL_PREFIX)) {
      return PORTAL_PUBLIC_PATHS.includes(trimTrailingSlashes(candidate)) ? null : "customer";
    }
  }
  return null;
}

/**
 * "/login?next=<original path and query>" for the given session kind. Next's
 * internal `_rsc` cache-busting param is dropped, and an over-long original
 * URL is dropped entirely (a bare login page is safer than an oversized one).
 */
export function buildLoginRedirect(kind, pathname, search = "") {
  const loginPath = LOGIN_PATHS[kind];

  const params = new URLSearchParams(search);
  params.delete("_rsc");
  const query = params.toString();
  const original = `${pathname}${query ? `?${query}` : ""}`;

  if (original.length > MAX_REDIRECT_LENGTH) return loginPath;
  return `${loginPath}?${new URLSearchParams({ next: original }).toString()}`;
}

/**
 * The whole decision. `staffToken` / `customerToken` are the raw values of
 * the two session cookies (or undefined). Returns { allowed: true } or
 * { allowed: false, redirectTo }.
 */
export function evaluateRouteAccess({ pathname, search = "", staffToken, customerToken }) {
  const required = getRequiredSession(pathname);
  if (!required) return { allowed: true };

  const token = required === "staff" ? staffToken : customerToken;
  if (isPlausibleSessionToken(token)) return { allowed: true };

  return { allowed: false, redirectTo: buildLoginRedirect(required, pathname, search) };
}
