import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import { proxy, config } from "@/proxy";
import { SESSION_COOKIE_NAME, CUSTOMER_SESSION_COOKIE_NAME } from "@/lib/auth/cookie-names";
import { SESSION_COOKIE_NAME as staffNameFromSessionModule } from "@/lib/auth/session";
import { CUSTOMER_SESSION_COOKIE_NAME as customerNameFromCustomerModule } from "@/lib/portal/current-customer";

const ORIGIN = "http://localhost:3000";
const VALID_TOKEN = "0123456789abcdef".repeat(4);

function makeRequest(pathAndQuery, cookies = {}) {
  const cookieHeader = Object.entries(cookies)
    .map(([name, value]) => `${name}=${value}`)
    .join("; ");
  return new NextRequest(`${ORIGIN}${pathAndQuery}`, cookieHeader ? { headers: { cookie: cookieHeader } } : {});
}

function passesThrough(response) {
  return response.headers.get("x-middleware-next") === "1";
}

function redirectOf(response) {
  const location = response.headers.get("location");
  return {
    status: response.status,
    url: location ? new URL(location) : null,
  };
}

const STAFF_PATHS = [
  "/tickets",
  "/analytics",
  "/profile",
  "/admin",
  "/admin/agents",
  "/admin/audit",
  "/admin/customers",
  "/admin/sla-policy",
  "/admin/teams",
  "/admin/tickets",
];
const PORTAL_PROTECTED_PATHS = ["/portal", "/portal/tickets", "/portal/tickets/new", "/portal/tickets/abc123", "/portal/profile"];
const PUBLIC_PATHS = ["/", "/login", "/set-password", "/portal/login", "/portal/register", "/portal/forgot-password", "/portal/reset-password"];

describe("cookie names", () => {
  it("keeps the existing cookie names unchanged", () => {
    expect(SESSION_COOKIE_NAME).toBe("sd_session");
    expect(CUSTOMER_SESSION_COOKIE_NAME).toBe("sd_customer_session");
  });

  it("are the same values the existing auth modules export (single source of truth)", () => {
    expect(staffNameFromSessionModule).toBe(SESSION_COOKIE_NAME);
    expect(customerNameFromCustomerModule).toBe(CUSTOMER_SESSION_COOKIE_NAME);
  });

  it("are different cookies, so the two session systems cannot be confused", () => {
    expect(SESSION_COOKIE_NAME).not.toBe(CUSTOMER_SESSION_COOKIE_NAME);
  });
});

describe("proxy", () => {
  describe("signed-out visitors", () => {
    it.each(STAFF_PATHS)("redirects %s to /login with the destination preserved", (pathname) => {
      const { status, url } = redirectOf(proxy(makeRequest(pathname)));
      expect(status).toBe(307);
      expect(url.origin).toBe(ORIGIN);
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("next")).toBe(pathname);
    });

    it.each(PORTAL_PROTECTED_PATHS)("redirects %s to /portal/login with the destination preserved", (pathname) => {
      const { status, url } = redirectOf(proxy(makeRequest(pathname)));
      expect(status).toBe(307);
      expect(url.pathname).toBe("/portal/login");
      expect(url.searchParams.get("next")).toBe(pathname);
    });

    it("preserves the query string, including a /tickets?ticket=ID deep link", () => {
      const { url } = redirectOf(proxy(makeRequest("/tickets?ticket=65f1c2a3b4d5e6f708192a3b")));
      expect(url.pathname).toBe("/login");
      expect(url.searchParams.get("next")).toBe("/tickets?ticket=65f1c2a3b4d5e6f708192a3b");
    });

    it.each(PUBLIC_PATHS)("lets public path %s through", (pathname) => {
      expect(passesThrough(proxy(makeRequest(pathname)))).toBe(true);
    });
  });

  describe("signed-in staff (a plausible staff cookie)", () => {
    it.each(STAFF_PATHS)("lets %s through (role checks stay in the layouts)", (pathname) => {
      expect(passesThrough(proxy(makeRequest(pathname, { [SESSION_COOKIE_NAME]: VALID_TOKEN })))).toBe(true);
    });

    it("sends staff who open a portal page to the customer login", () => {
      const { url } = redirectOf(proxy(makeRequest("/portal/tickets", { [SESSION_COOKIE_NAME]: VALID_TOKEN })));
      expect(url.pathname).toBe("/portal/login");
    });

    it("does not bounce a signed-in user off the login page (no stale-cookie redirect loop)", () => {
      expect(passesThrough(proxy(makeRequest("/login", { [SESSION_COOKIE_NAME]: VALID_TOKEN })))).toBe(true);
    });
  });

  describe("signed-in customers (a plausible customer cookie)", () => {
    it.each(PORTAL_PROTECTED_PATHS)("lets %s through", (pathname) => {
      expect(passesThrough(proxy(makeRequest(pathname, { [CUSTOMER_SESSION_COOKIE_NAME]: VALID_TOKEN })))).toBe(true);
    });

    it.each(STAFF_PATHS)("keeps customers out of staff route %s", (pathname) => {
      const { status, url } = redirectOf(proxy(makeRequest(pathname, { [CUSTOMER_SESSION_COOKIE_NAME]: VALID_TOKEN })));
      expect(status).toBe(307);
      expect(url.pathname).toBe("/login");
    });

    it("does not bounce a signed-in customer off the portal login page", () => {
      expect(passesThrough(proxy(makeRequest("/portal/login", { [CUSTOMER_SESSION_COOKIE_NAME]: VALID_TOKEN })))).toBe(true);
    });
  });

  describe("invalid, expired-looking and malformed cookies", () => {
    it.each([
      ["empty", ""],
      ["too short", "abc123"],
      ["uppercase hex", "A".repeat(64)],
      ["non-hex", "z".repeat(64)],
      ["too long", "a".repeat(65)],
    ])("treats a %s staff cookie as signed out", (_label, value) => {
      const { status, url } = redirectOf(proxy(makeRequest("/tickets", { [SESSION_COOKIE_NAME]: value })));
      expect(status).toBe(307);
      expect(url.pathname).toBe("/login");
    });

    it("treats a malformed customer cookie as signed out", () => {
      const { url } = redirectOf(proxy(makeRequest("/portal", { [CUSTOMER_SESSION_COOKIE_NAME]: "not-a-token" })));
      expect(url.pathname).toBe("/portal/login");
    });

    it("lets a well-formed cookie through even though only the database can say if it is valid (that check stays in the layouts)", () => {
      // A random 64-hex string passes the optimistic gate by design; requireUser() in the
      // layout rejects it because no such session exists.
      expect(passesThrough(proxy(makeRequest("/tickets", { [SESSION_COOKIE_NAME]: "ab".repeat(32) })))).toBe(true);
    });

    it("ignores a differently named cookie", () => {
      const { status } = redirectOf(proxy(makeRequest("/tickets", { session: VALID_TOKEN, sd_session_x: VALID_TOKEN })));
      expect(status).toBe(307);
    });
  });

  describe("unusual spellings of protected paths", () => {
    it.each(["/%61dmin", "/%61dmin/audit", "/%74ickets", "/admin%2Fagents", "/tickets/"])(
      "does not let %s skip the gate",
      (pathname) => {
        const { status, url } = redirectOf(proxy(makeRequest(pathname)));
        expect(status).toBe(307);
        expect(url.pathname).toBe("/login");
      }
    );
  });

  describe("Next's internal request parameters", () => {
    it("does not leak the _rsc cache-busting param into ?next=", () => {
      const { url } = redirectOf(proxy(makeRequest("/tickets?_rsc=abc12")));
      expect(url.searchParams.get("next")).toBe("/tickets");
    });
  });
});

describe("proxy matcher", () => {
  // Next compiles each matcher entry with path-to-regexp; for this pattern (a single
  // "/(...)" group) the source is a valid JavaScript regular expression as written.
  const matcherRegexes = config.matcher.map((pattern) => new RegExp(`^${pattern}$`));
  const isInvoked = (pathname) => matcherRegexes.some((regex) => regex.test(pathname));

  it("is a static array of strings (Next requires constants)", () => {
    expect(Array.isArray(config.matcher)).toBe(true);
    expect(config.matcher.every((entry) => typeof entry === "string" && entry.startsWith("/"))).toBe(true);
  });

  it("runs on every protected path", () => {
    for (const pathname of [...STAFF_PATHS, ...PORTAL_PROTECTED_PATHS]) {
      expect(isInvoked(pathname), pathname).toBe(true);
    }
  });

  it("also runs on public pages and odd spellings, so routing differences cannot create a gap", () => {
    for (const pathname of [...PUBLIC_PATHS, "/%61dmin", "/tickets/", "/admin%2Fagents"]) {
      expect(isInvoked(pathname), pathname).toBe(true);
    }
  });

  it("excludes API routes, Next's static assets and the favicon", () => {
    for (const pathname of ["/api/tickets", "/api/auth/login", "/_next/static/chunks/app.js", "/_next/image", "/favicon.ico"]) {
      expect(isInvoked(pathname), pathname).toBe(false);
    }
  });
});

describe("proxy imports", () => {
  it("never imports database-backed or request-scoped auth modules", () => {
    const root = path.resolve(__dirname, "../..");
    for (const file of ["proxy.js", "lib/auth/route-access.js", "lib/auth/cookie-names.js"]) {
      const source = fs.readFileSync(path.join(root, file), "utf8");
      const importLines = source.split("\n").filter((line) => /^\s*(import\b|.*\brequire\()/.test(line));
      const joined = importLines.join("\n");
      for (const forbidden of [
        "lib/auth/session",
        "lib/portal/current-customer",
        "lib/auth/authorization",
        "authService",
        "customerAuthService",
        "server/utils/db",
        "server/models",
        "mongoose",
        "bcrypt",
        "next/headers",
      ]) {
        expect(joined.includes(forbidden), `${file} imports ${forbidden}`).toBe(false);
      }
    }
  });
});
