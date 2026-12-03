import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, CUSTOMER_SESSION_COOKIE_NAME } from "@/lib/auth/cookie-names";
import { evaluateRouteAccess } from "@/lib/auth/route-access";

/**
 * Optimistic route gate (Next.js 16 `proxy`, formerly `middleware`).
 *
 * Sends a visitor with no plausible session cookie for a protected area to
 * the matching login page, preserving where they were headed (?next=). It
 * reads cookies only — no database, no session verification, no roles — so
 * a cookie that merely LOOKS valid is let through and is judged by the real
 * checks that remain in place: requireUser / requireRole / requireCustomer in
 * the layouts, and getCurrentUser / assertApiRole in the API routes. The rules
 * live in lib/auth/route-access.js (pure, unit-tested).
 *
 * Do not import lib/auth/session.js or lib/portal/current-customer.js here:
 * they pull in Mongoose and bcrypt. Cookie names come from cookie-names.js.
 */
export function proxy(request) {
  const { pathname, search } = request.nextUrl;

  const decision = evaluateRouteAccess({
    pathname,
    search,
    staffToken: request.cookies.get(SESSION_COOKIE_NAME)?.value,
    customerToken: request.cookies.get(CUSTOMER_SESSION_COOKIE_NAME)?.value,
  });

  if (decision.allowed) return NextResponse.next();
  return NextResponse.redirect(new URL(decision.redirectTo, request.url));
}

// Runs on everything except API routes (which answer with their own JSON
// 401/403), Next's static/image assets, and the favicon. Which paths are
// actually protected is decided by getRequiredSession(), not by this
// pattern, so a path spelled in an unusual (e.g. percent-encoded) way is
// still evaluated. Next's docs recommend running auth proxies broadly.
export const config = {
  matcher: ["/((?!api/|_next/static/|_next/image|favicon\\.ico).*)"],
};
