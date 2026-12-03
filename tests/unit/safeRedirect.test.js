import { describe, it, expect } from "vitest";
import { getSafeRedirect } from "@/lib/auth/safe-redirect";
import { MAX_REDIRECT_LENGTH } from "@/lib/auth/route-access";

const ORIGIN = "http://app.example";

// Inputs an attacker could put in /login?next=... to bounce a victim elsewhere.
const MALICIOUS_INPUTS = [
  "//evil.com",
  "//evil.com/tickets",
  "///evil.com",
  "/\\evil.com",
  "/\\/evil.com",
  "\\\\evil.com",
  "\\/evil.com",
  "https://evil.com",
  "http://evil.com/tickets",
  "HTTP://EVIL.COM",
  "http://localhost/tickets",
  "ftp://evil.com",
  "javascript:alert(1)",
  "JaVaScRiPt:alert(1)",
  "data:text/html,<script>alert(1)</script>",
  "vbscript:msgbox(1)",
  "evil.com",
  "www.evil.com/tickets",
  "tickets",
  "./tickets",
  "../tickets",
  "",
  "   ",
  "/",
  "/login",
  "/set-password",
  "/ticketsevil",
  "/tickets@evil.com",
  "/admin.evil.com",
  "/api/tickets",
  "/tickets\r\nSet-Cookie: x=1",
  "/tickets\nLocation: //evil.com",
  "/tickets\t//evil.com",
  "/\u0000tickets",
  "/tickets/\u007f",
  "/%2F%2Fevil.com",
  "%2F%2Fevil.com",
  "%5C%5Cevil.com",
  "/tickets/../../etc/passwd",
  "/tickets/%2e%2e/%2e%2e/evil",
  "x".repeat(MAX_REDIRECT_LENGTH + 1),
  `/tickets?x=${"a".repeat(MAX_REDIRECT_LENGTH)}`,
];

describe("getSafeRedirect", () => {
  describe("staff login", () => {
    it.each([
      ["/tickets", "/tickets"],
      ["/tickets?ticket=65f1c2a3b4d5e6f708192a3b", "/tickets?ticket=65f1c2a3b4d5e6f708192a3b"],
      ["/tickets/", "/tickets/"],
      ["/analytics", "/analytics"],
      ["/analytics?range=7d&team=a", "/analytics?range=7d&team=a"],
      ["/profile", "/profile"],
      ["/admin", "/admin"],
      ["/admin/audit", "/admin/audit"],
      ["/admin/teams?x=1", "/admin/teams?x=1"],
    ])("keeps the legitimate destination %s", (input, expected) => {
      expect(getSafeRedirect(input, "staff")).toBe(expected);
    });

    it("preserves the /tickets?ticket=ID deep link exactly", () => {
      expect(getSafeRedirect("/tickets?ticket=abc123", "staff")).toBe("/tickets?ticket=abc123");
    });

    it("drops a #fragment (never sent to the server) but keeps the query", () => {
      expect(getSafeRedirect("/tickets?ticket=abc#section", "staff")).toBe("/tickets?ticket=abc");
    });

    it("resolves dot-segments instead of trusting them", () => {
      expect(getSafeRedirect("/tickets/../admin", "staff")).toBe("/admin");
      expect(getSafeRedirect("/tickets/%2e%2e/admin", "staff")).toBe("/admin");
      expect(getSafeRedirect("/tickets/%2E%2E/admin", "staff")).toBe("/admin");
    });

    it("keeps an embedded URL in the query as inert query text", () => {
      expect(getSafeRedirect("/tickets?next=//evil.com", "staff")).toBe("/tickets?next=//evil.com");
    });

    it("uses the first value when ?next= is repeated", () => {
      expect(getSafeRedirect(["/admin/teams", "/tickets"], "staff")).toBe("/admin/teams");
      expect(getSafeRedirect(["//evil.com", "/tickets?ticket=1"], "staff")).toBe("/tickets");
    });

    it("falls back to /tickets for a customer-area destination", () => {
      expect(getSafeRedirect("/portal", "staff")).toBe("/tickets");
      expect(getSafeRedirect("/portal/tickets/abc", "staff")).toBe("/tickets");
    });

    it.each(MALICIOUS_INPUTS)("rejects %j and falls back to /tickets", (input) => {
      expect(getSafeRedirect(input, "staff")).toBe("/tickets");
    });
  });

  describe("customer login", () => {
    it.each([
      ["/portal", "/portal"],
      ["/portal/tickets", "/portal/tickets"],
      ["/portal/tickets/new", "/portal/tickets/new"],
      ["/portal/tickets/abc123?x=1", "/portal/tickets/abc123?x=1"],
      ["/portal/profile", "/portal/profile"],
    ])("keeps the legitimate destination %s", (input, expected) => {
      expect(getSafeRedirect(input, "customer")).toBe(expected);
    });

    it("falls back to /portal for staff-area destinations", () => {
      for (const input of ["/tickets", "/tickets?ticket=1", "/admin", "/analytics", "/profile"]) {
        expect(getSafeRedirect(input, "customer")).toBe("/portal");
      }
    });

    it("does not bounce back to a signed-out portal page after login", () => {
      for (const input of [
        "/portal/login",
        "/portal/login/",
        "/portal/register",
        "/portal/forgot-password",
        "/portal/reset-password?token=abc",
      ]) {
        expect(getSafeRedirect(input, "customer")).toBe("/portal");
      }
    });

    it("rejects a boundary-spoofing path", () => {
      expect(getSafeRedirect("/portalx", "customer")).toBe("/portal");
      expect(getSafeRedirect("/portal.evil.com", "customer")).toBe("/portal");
    });

    it.each(MALICIOUS_INPUTS)("rejects %j and falls back to /portal", (input) => {
      expect(getSafeRedirect(input, "customer")).toBe("/portal");
    });
  });

  describe("non-string and unexpected input", () => {
    it.each([
      ["undefined", undefined],
      ["null", null],
      ["a number", 123],
      ["a boolean", true],
      ["an object", { next: "/tickets" }],
      ["an empty array", []],
      ["an array of non-strings", [123, "/tickets"]],
    ])("treats %s as no destination", (_label, input) => {
      expect(getSafeRedirect(input, "staff")).toBe("/tickets");
      expect(getSafeRedirect(input, "customer")).toBe("/portal");
    });

    it("defaults an unknown login kind to the staff landing page", () => {
      expect(getSafeRedirect("//evil.com", "something-else")).toBe("/tickets");
      expect(getSafeRedirect(undefined, undefined)).toBe("/tickets");
    });
  });

  describe("output guarantee", () => {
    it("always returns a same-origin, root-relative path, whatever the input", () => {
      const inputs = [...MALICIOUS_INPUTS, "/tickets", "/tickets?ticket=1", "/admin/audit", "/portal/tickets/x"];
      for (const kind of ["staff", "customer"]) {
        for (const input of inputs) {
          const result = getSafeRedirect(input, kind);
          expect(result.startsWith("/")).toBe(true);
          expect(result.startsWith("//")).toBe(false);
          expect(result.includes("\\")).toBe(false);
          expect(/[\u0000-\u001f\u007f]/.test(result)).toBe(false);
          expect(new URL(result, ORIGIN).origin).toBe(ORIGIN);
        }
      }
    });
  });
});
