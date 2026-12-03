import { describe, it, expect } from "vitest";
import {
  getRequiredSession,
  isPlausibleSessionToken,
  buildLoginRedirect,
  evaluateRouteAccess,
  isPathWithin,
  MAX_REDIRECT_LENGTH,
} from "@/lib/auth/route-access";

const VALID_TOKEN = "0123456789abcdef".repeat(4); // 64 lowercase hex chars
const OTHER_VALID_TOKEN = "f".repeat(64);

describe("route-access", () => {
  describe("getRequiredSession", () => {
    it.each([
      "/tickets",
      "/tickets/",
      "/analytics",
      "/profile",
      "/admin",
      "/admin/agents",
      "/admin/audit",
      "/admin/customers",
      "/admin/sla-policy",
      "/admin/teams",
      "/admin/tickets",
    ])("%s needs a staff session", (path) => {
      expect(getRequiredSession(path)).toBe("staff");
    });

    it.each([
      "/portal",
      "/portal/",
      "/portal/tickets",
      "/portal/tickets/new",
      "/portal/tickets/65f1c2a3b4d5e6f708192a3b",
      "/portal/profile",
    ])("%s needs a customer session", (path) => {
      expect(getRequiredSession(path)).toBe("customer");
    });

    it("protects a portal page nobody has listed as public (secure by default)", () => {
      expect(getRequiredSession("/portal/some-future-page")).toBe("customer");
    });

    it.each([
      "/",
      "/login",
      "/set-password",
      "/portal/login",
      "/portal/login/",
      "/portal/register",
      "/portal/forgot-password",
      "/portal/reset-password",
    ])("%s is public", (path) => {
      expect(getRequiredSession(path)).toBeNull();
    });

    it("does not treat unrelated paths as protected", () => {
      for (const path of ["/api/tickets", "/_next/static/chunks/a.js", "/favicon.ico", "/some-other-page"]) {
        expect(getRequiredSession(path)).toBeNull();
      }
    });

    it("matches on a path boundary, not a string prefix", () => {
      for (const path of ["/ticketsX", "/administrator", "/profiles", "/analytics-old", "/portalx"]) {
        expect(getRequiredSession(path)).toBeNull();
      }
      expect(isPathWithin("/admin/agents", "/admin")).toBe(true);
      expect(isPathWithin("/administrator", "/admin")).toBe(false);
    });

    it("sees through percent-encoded spellings of protected paths", () => {
      expect(getRequiredSession("/%61dmin")).toBe("staff");
      expect(getRequiredSession("/admin%2Fagents")).toBe("staff");
      expect(getRequiredSession("/%74ickets")).toBe("staff");
      expect(getRequiredSession("/%70ortal/tickets")).toBe("customer");
    });

    it("does not throw on malformed percent-encoding", () => {
      expect(() => getRequiredSession("/admin/%E0%A4%A")).not.toThrow();
      expect(getRequiredSession("/admin/%E0%A4%A")).toBe("staff");
    });

    it("treats non-string input as public rather than throwing", () => {
      expect(getRequiredSession(undefined)).toBeNull();
      expect(getRequiredSession(null)).toBeNull();
    });
  });

  describe("isPlausibleSessionToken", () => {
    it("accepts exactly 64 lowercase hex characters", () => {
      expect(isPlausibleSessionToken(VALID_TOKEN)).toBe(true);
      expect(isPlausibleSessionToken("a".repeat(64))).toBe(true);
    });

    it.each([
      ["undefined", undefined],
      ["null", null],
      ["empty string", ""],
      ["a number", 12345],
      ["an object", {}],
      ["63 chars", "a".repeat(63)],
      ["65 chars", "a".repeat(65)],
      ["uppercase hex", "A".repeat(64)],
      ["non-hex letters", `${"a".repeat(63)}g`],
      ["whitespace padded", ` ${"a".repeat(64)}`],
      ["trailing newline", `${"a".repeat(64)}\n`],
      ["a prefix before a valid token", `x${VALID_TOKEN}`],
      ["two tokens joined", VALID_TOKEN + OTHER_VALID_TOKEN],
    ])("rejects %s", (_label, value) => {
      expect(isPlausibleSessionToken(value)).toBe(false);
    });
  });

  describe("buildLoginRedirect", () => {
    function nextParam(location) {
      return new URL(location, "http://localhost").searchParams.get("next");
    }

    it("builds the staff login URL carrying the original path and query", () => {
      const location = buildLoginRedirect("staff", "/tickets", "?ticket=abc123");
      expect(location.startsWith("/login?next=")).toBe(true);
      expect(nextParam(location)).toBe("/tickets?ticket=abc123");
    });

    it("builds the portal login URL for customers", () => {
      const location = buildLoginRedirect("customer", "/portal/tickets/abc", "");
      expect(location.startsWith("/portal/login?next=")).toBe(true);
      expect(nextParam(location)).toBe("/portal/tickets/abc");
    });

    it("works without a query string", () => {
      expect(nextParam(buildLoginRedirect("staff", "/admin/audit"))).toBe("/admin/audit");
    });

    it("drops Next's internal _rsc param but keeps real ones", () => {
      const location = buildLoginRedirect("staff", "/tickets", "?_rsc=abc12&ticket=xyz");
      expect(nextParam(location)).toBe("/tickets?ticket=xyz");
    });

    it("falls back to the bare login page when the original URL is too long", () => {
      const huge = `?x=${"a".repeat(MAX_REDIRECT_LENGTH)}`;
      expect(buildLoginRedirect("staff", "/tickets", huge)).toBe("/login");
      expect(buildLoginRedirect("customer", "/portal", huge)).toBe("/portal/login");
    });
  });

  describe("evaluateRouteAccess", () => {
    it("lets public paths through with no cookies at all", () => {
      for (const pathname of ["/", "/login", "/set-password", "/portal/login", "/portal/register"]) {
        expect(evaluateRouteAccess({ pathname })).toEqual({ allowed: true });
      }
    });

    it("sends a signed-out visitor to staff login, keeping the destination", () => {
      const decision = evaluateRouteAccess({ pathname: "/tickets", search: "?ticket=abc" });
      expect(decision.allowed).toBe(false);
      expect(decision.redirectTo).toBe("/login?next=%2Ftickets%3Fticket%3Dabc");
    });

    it("sends a signed-out visitor to customer login for portal paths", () => {
      const decision = evaluateRouteAccess({ pathname: "/portal/tickets/new" });
      expect(decision).toEqual({ allowed: false, redirectTo: "/portal/login?next=%2Fportal%2Ftickets%2Fnew" });
    });

    it("lets a staff cookie through on every staff path, including /admin (roles are NOT checked here)", () => {
      for (const pathname of ["/tickets", "/analytics", "/profile", "/admin", "/admin/audit"]) {
        expect(evaluateRouteAccess({ pathname, staffToken: VALID_TOKEN })).toEqual({ allowed: true });
      }
    });

    it("lets a customer cookie through on portal paths", () => {
      for (const pathname of ["/portal", "/portal/tickets", "/portal/profile"]) {
        expect(evaluateRouteAccess({ pathname, customerToken: VALID_TOKEN })).toEqual({ allowed: true });
      }
    });

    it("keeps the two cookies separate: a customer cookie never opens staff routes", () => {
      for (const pathname of ["/tickets", "/analytics", "/profile", "/admin", "/admin/teams"]) {
        const decision = evaluateRouteAccess({ pathname, customerToken: VALID_TOKEN });
        expect(decision.allowed).toBe(false);
        expect(decision.redirectTo.startsWith("/login?next=")).toBe(true);
      }
    });

    it("keeps the two cookies separate: a staff cookie never opens portal routes", () => {
      for (const pathname of ["/portal", "/portal/tickets", "/portal/profile"]) {
        const decision = evaluateRouteAccess({ pathname, staffToken: VALID_TOKEN });
        expect(decision.allowed).toBe(false);
        expect(decision.redirectTo.startsWith("/portal/login?next=")).toBe(true);
      }
    });

    it("rejects malformed cookie values on protected paths", () => {
      for (const staffToken of ["", "abc", "A".repeat(64), "g".repeat(64), `${VALID_TOKEN}00`, undefined]) {
        expect(evaluateRouteAccess({ pathname: "/tickets", staffToken }).allowed).toBe(false);
      }
    });

    it("rejects an encoded spelling of a protected path just like the plain one", () => {
      expect(evaluateRouteAccess({ pathname: "/%61dmin/audit" }).allowed).toBe(false);
      expect(evaluateRouteAccess({ pathname: "/%61dmin/audit", staffToken: VALID_TOKEN }).allowed).toBe(true);
    });

    it("never redirects away from a login page, even with a plausible cookie (no stale-cookie loop)", () => {
      expect(evaluateRouteAccess({ pathname: "/login", staffToken: VALID_TOKEN })).toEqual({ allowed: true });
      expect(evaluateRouteAccess({ pathname: "/portal/login", customerToken: VALID_TOKEN })).toEqual({
        allowed: true,
      });
    });
  });
});
