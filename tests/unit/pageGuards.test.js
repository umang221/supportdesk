import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

/**
 * Source-level regression test for the page-authorization hotfix.
 *
 * A page that only called getCurrentUser()/getCurrentCustomer() (which return
 * null for signed-out visitors) still ran its data queries, and Next shipped
 * that data in the body of the layout's redirect. Every protected page must
 * therefore call its own require*() guard BEFORE anything else is awaited.
 * This reads the page source (no database, no JSX parsing needed), so it
 * also fails if a NEW protected page is added without a guard.
 */

const ROOT = path.resolve(__dirname, "../..");

const GUARDS = {
  staff: {
    call: /\bawait\s+requireUser\(\)/,
    name: "requireUser",
    importFrom: "@/lib/auth/session",
  },
  admin: {
    call: /\bawait\s+requireRole\(\["admin"\]\)/,
    name: "requireRole",
    importFrom: "@/lib/auth/authorization",
  },
  portal: {
    call: /\bawait\s+requireCustomer\(\)/,
    name: "requireCustomer",
    importFrom: "@/lib/portal/current-customer",
  },
};

const PROTECTED_PAGES = {
  "app/tickets/page.js": "staff",
  "app/analytics/page.js": "staff",
  "app/profile/page.js": "staff",
  "app/admin/page.js": "admin",
  "app/admin/agents/page.js": "admin",
  "app/admin/audit/page.js": "admin",
  "app/admin/customers/page.js": "admin",
  "app/admin/sla-policy/page.js": "admin",
  "app/admin/teams/page.js": "admin",
  "app/admin/tickets/page.js": "admin",
  "app/portal/(app)/page.js": "portal",
  "app/portal/(app)/tickets/page.js": "portal",
  "app/portal/(app)/tickets/new/page.js": "portal",
  "app/portal/(app)/tickets/[id]/page.js": "portal",
  "app/portal/(app)/profile/page.js": "portal",
};

// Layouts keep their own guard as a second layer.
const PROTECTED_LAYOUTS = {
  "app/tickets/layout.js": "staff",
  "app/analytics/layout.js": "staff",
  "app/profile/layout.js": "staff",
  "app/admin/layout.js": "admin",
  "app/portal/(app)/layout.js": "portal",
};

const PROTECTED_ROOTS = ["app/tickets", "app/analytics", "app/profile", "app/admin", "app/portal/(app)"];

function readSource(relativePath) {
  return fs.readFileSync(path.join(ROOT, relativePath), "utf8");
}

/** Removes block and line comments so words in comments can't satisfy or break a check. */
function stripComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
}

/** Every `await <expression>` in source order, e.g. ["params", "requireUser", "listTickets"]. */
function awaitedExpressions(source) {
  const found = [];
  for (const match of source.matchAll(/\bawait\s+\(?\s*([A-Za-z_$][\w$.]*)/g)) found.push(match[1]);
  return found;
}

/** Names imported from the data-service layer, e.g. ["listUsersForAdmin", "listTeams"]. */
function importedServiceFunctions(source) {
  const names = [];
  for (const match of source.matchAll(/import\s*\{([^}]*)\}\s*from\s*"@\/server\/services\/[^"]+"/g)) {
    for (const part of match[1].split(",")) {
      const name = part.trim().split(/\s+as\s+/).pop();
      if (name) names.push(name);
    }
  }
  return names;
}

function findPageFiles(rootRelative) {
  const results = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(path.join(ROOT, directory), { withFileTypes: true })) {
      const relative = `${directory}/${entry.name}`;
      if (entry.isDirectory()) walk(relative);
      else if (entry.name === "page.js") results.push(relative);
    }
  };
  walk(rootRelative);
  return results;
}

describe("protected page guards", () => {
  it("registers every page.js under the protected areas (a new page without a guard fails here)", () => {
    const onDisk = PROTECTED_ROOTS.flatMap(findPageFiles).sort();
    expect(onDisk).toEqual(Object.keys(PROTECTED_PAGES).sort());
  });

  describe.each(Object.entries(PROTECTED_PAGES))("%s", (page, kind) => {
    const guard = GUARDS[kind];
    const source = stripComments(readSource(page));

    it(`calls ${guard.name} and imports it from ${guard.importFrom}`, () => {
      expect(source).toMatch(guard.call);
      const importLine = new RegExp(`import\\s*\\{[^}]*\\b${guard.name}\\b[^}]*\\}\\s*from\\s*"${guard.importFrom}"`);
      expect(source).toMatch(importLine);
    });

    it("does not fall back to the nullable getCurrentUser()/getCurrentCustomer()", () => {
      expect(source).not.toMatch(/\bgetCurrentUser\b/);
      expect(source).not.toMatch(/\bgetCurrentCustomer\b/);
    });

    it("awaits the guard before anything else (only props like params/searchParams may come first)", () => {
      const awaited = awaitedExpressions(source).filter((name) => name !== "params" && name !== "searchParams");
      expect(awaited[0]).toBe(guard.name);
    });

    it("does not call any data-service function before the guard", () => {
      const guardIndex = source.search(guard.call);
      expect(guardIndex).toBeGreaterThan(-1);
      for (const name of importedServiceFunctions(source)) {
        const callIndex = source.search(new RegExp(`\\b${name}\\s*\\(`));
        if (callIndex !== -1) {
          expect(callIndex, `${name}() is called before the guard in ${page}`).toBeGreaterThan(guardIndex);
        }
      }
    });
  });

  describe("layouts keep their own guard as a second layer", () => {
    it.each(Object.entries(PROTECTED_LAYOUTS))("%s", (layout, kind) => {
      expect(stripComments(readSource(layout))).toMatch(GUARDS[kind].call);
    });
  });

  it("admin pages require the admin role specifically, never just a signed-in user", () => {
    for (const [page, kind] of Object.entries(PROTECTED_PAGES)) {
      if (kind !== "admin") continue;
      const source = stripComments(readSource(page));
      expect(source, page).toMatch(/requireRole\(\["admin"\]\)/);
      expect(source, page).not.toMatch(/\brequireUser\b/);
    }
  });
});
