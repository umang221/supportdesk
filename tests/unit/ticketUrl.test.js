import { describe, it, expect } from "vitest";
import { normalizeTicketParam, readTicketIdFromSearch, withTicketParam } from "@/lib/utils/ticket-url";

describe("ticket-url", () => {
  describe("normalizeTicketParam", () => {
    it("returns a trimmed id string", () => {
      expect(normalizeTicketParam("  abc123 ")).toBe("abc123");
    });

    it("takes the first value when the param is repeated", () => {
      expect(normalizeTicketParam(["first", "second"])).toBe("first");
    });

    it("rejects missing, empty, non-string and oversized values", () => {
      expect(normalizeTicketParam(undefined)).toBeNull();
      expect(normalizeTicketParam("")).toBeNull();
      expect(normalizeTicketParam("   ")).toBeNull();
      expect(normalizeTicketParam(42)).toBeNull();
      expect(normalizeTicketParam("x".repeat(65))).toBeNull();
    });
  });

  describe("readTicketIdFromSearch", () => {
    it("reads the ticket param from a query string", () => {
      expect(readTicketIdFromSearch("?ticket=abc&x=1")).toBe("abc");
    });

    it("is null when there is no ticket param or no query", () => {
      expect(readTicketIdFromSearch("?x=1")).toBeNull();
      expect(readTicketIdFromSearch("")).toBeNull();
      expect(readTicketIdFromSearch(undefined)).toBeNull();
    });
  });

  describe("withTicketParam", () => {
    it("adds the ticket param", () => {
      expect(withTicketParam({ pathname: "/tickets" }, "abc")).toBe("/tickets?ticket=abc");
    });

    it("replaces an existing ticket param and keeps other params and the hash", () => {
      expect(
        withTicketParam({ pathname: "/tickets", search: "?ticket=old&view=mine", hash: "#top" }, "new")
      ).toBe("/tickets?ticket=new&view=mine#top");
    });

    it("removes the ticket param when id is null, leaving no dangling '?'", () => {
      expect(withTicketParam({ pathname: "/tickets", search: "?ticket=abc" }, null)).toBe("/tickets");
      expect(withTicketParam({ pathname: "/tickets", search: "?ticket=abc&view=mine" }, null)).toBe(
        "/tickets?view=mine"
      );
    });

    it("encodes unusual ids safely", () => {
      expect(withTicketParam({ pathname: "/tickets" }, "a b&c")).toBe("/tickets?ticket=a+b%26c");
    });
  });
});
