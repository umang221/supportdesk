import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import User from "@/server/models/User";
import Customer from "@/server/models/Customer";
import Session from "@/server/models/Session";
import CustomerSession from "@/server/models/CustomerSession";
import { createTestUser, createTestCustomer } from "../helpers/factories";

/**
 * Behaviour of the guards that every protected page now calls before it
 * fetches any data (requireUser / requireRole(["admin"]) / requireCustomer),
 * exercised against REAL sessions, users and customers in the test database.
 * That each page really calls its guard first is enforced separately by
 * tests/unit/pageGuards.test.js (the page files contain JSX in .js files,
 * which the current Vitest config cannot import).
 *
 * Only the cookie store and next/navigation's redirect / forbidden are faked
 * (replaced by recognizable throws), because Next's request scope can't be
 * created from Vitest.
 */

const signals = vi.hoisted(() => {
  class RedirectSignal extends Error {
    constructor(url) {
      super(`redirect:${url}`);
      this.url = url;
    }
  }
  class ForbiddenSignal extends Error {}
  return { RedirectSignal, ForbiddenSignal };
});

const cookieJar = vi.hoisted(() => ({ staff: null, customer: null }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name) => {
      if (name === "sd_session" && cookieJar.staff) return { value: cookieJar.staff };
      if (name === "sd_customer_session" && cookieJar.customer) return { value: cookieJar.customer };
      return undefined;
    },
  }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url) => {
    throw new signals.RedirectSignal(url);
  },
  forbidden: () => {
    throw new signals.ForbiddenSignal();
  },
}));

const { requireUser } = await import("@/lib/auth/session");
const { requireRole } = await import("@/lib/auth/authorization");
const { requireCustomer } = await import("@/lib/portal/current-customer");
const { createSession } = await import("@/server/services/authService");
const { createCustomerSession } = await import("@/server/services/customerAuthService");

const FAKE_TOKEN = "cd".repeat(32); // well-formed (64 hex) but no such session exists
const createdUserIds = [];
const createdCustomerIds = [];
const createdSessionTokens = [];
const createdCustomerSessionTokens = [];

afterAll(async () => {
  await Session.deleteMany({ sessionToken: { $in: createdSessionTokens } });
  await CustomerSession.deleteMany({ sessionToken: { $in: createdCustomerSessionTokens } });
  await User.deleteMany({ _id: { $in: createdUserIds } });
  await Customer.deleteMany({ _id: { $in: createdCustomerIds } });
});

beforeEach(() => {
  cookieJar.staff = null;
  cookieJar.customer = null;
});

async function staffSession(role) {
  const { user } = await createTestUser({ role });
  createdUserIds.push(user._id);
  const { token } = await createSession(user._id);
  createdSessionTokens.push(token);
  return { user, token };
}

async function customerSession() {
  const customer = await createTestCustomer();
  createdCustomerIds.push(customer._id);
  const { token } = await createCustomerSession(customer._id);
  createdCustomerSessionTokens.push(token);
  return { customer, token };
}

const ADMIN_ONLY = ["admin"];

describe("requireUser (staff pages)", () => {
  it("redirects a signed-out visitor to /login", async () => {
    await expect(requireUser()).rejects.toMatchObject({ url: "/login" });
  });

  it("redirects a fake but well-formed cookie (no such session)", async () => {
    cookieJar.staff = FAKE_TOKEN;
    await expect(requireUser()).rejects.toMatchObject({ url: "/login" });
  });

  it("redirects a malformed cookie", async () => {
    cookieJar.staff = "not-a-token";
    await expect(requireUser()).rejects.toMatchObject({ url: "/login" });
  });

  it("redirects an expired session", async () => {
    const { token } = await staffSession("agent");
    await Session.updateOne({ sessionToken: token }, { expiresAt: new Date(Date.now() - 1000) });
    cookieJar.staff = token;
    await expect(requireUser()).rejects.toMatchObject({ url: "/login" });
  });

  it("redirects a deactivated user even though the session row still exists", async () => {
    const { user, token } = await staffSession("agent");
    await User.updateOne({ _id: user._id }, { isActive: false });
    cookieJar.staff = token;
    await expect(requireUser()).rejects.toMatchObject({ url: "/login" });
  });

  it("returns the signed-in user for a valid session", async () => {
    const { user, token } = await staffSession("agent");
    cookieJar.staff = token;
    await expect(requireUser()).resolves.toMatchObject({ id: user._id.toString(), role: "agent" });
  });
});

describe("requireRole(['admin']) (admin pages)", () => {
  it("redirects a signed-out visitor to /login", async () => {
    await expect(requireRole(ADMIN_ONLY)).rejects.toMatchObject({ url: "/login" });
  });

  it("redirects a fake but well-formed cookie", async () => {
    cookieJar.staff = FAKE_TOKEN;
    await expect(requireRole(ADMIN_ONLY)).rejects.toMatchObject({ url: "/login" });
  });

  it("redirects an expired admin session", async () => {
    const { token } = await staffSession("admin");
    await Session.updateOne({ sessionToken: token }, { expiresAt: new Date(Date.now() - 1000) });
    cookieJar.staff = token;
    await expect(requireRole(ADMIN_ONLY)).rejects.toMatchObject({ url: "/login" });
  });

  it("redirects a deactivated admin", async () => {
    const { user, token } = await staffSession("admin");
    await User.updateOne({ _id: user._id }, { isActive: false });
    cookieJar.staff = token;
    await expect(requireRole(ADMIN_ONLY)).rejects.toMatchObject({ url: "/login" });
  });

  it.each(["agent", "team_lead"])("answers 403 (not a redirect) for a signed-in %s", async (role) => {
    const { token } = await staffSession(role);
    cookieJar.staff = token;
    await expect(requireRole(ADMIN_ONLY)).rejects.toBeInstanceOf(signals.ForbiddenSignal);
  });

  it("lets a signed-in admin through and returns that admin", async () => {
    const { user, token } = await staffSession("admin");
    cookieJar.staff = token;
    await expect(requireRole(ADMIN_ONLY)).resolves.toMatchObject({ id: user._id.toString(), role: "admin" });
  });

  it("an agent demoted from admin is refused on the very next call (role is re-read from the database)", async () => {
    const { user, token } = await staffSession("admin");
    cookieJar.staff = token;
    await expect(requireRole(ADMIN_ONLY)).resolves.toMatchObject({ role: "admin" });
    await User.updateOne({ _id: user._id }, { role: "agent" });
    await expect(requireRole(ADMIN_ONLY)).rejects.toBeInstanceOf(signals.ForbiddenSignal);
  });
});

describe("requireCustomer (portal pages)", () => {
  it("redirects a signed-out visitor to /portal/login", async () => {
    await expect(requireCustomer()).rejects.toMatchObject({ url: "/portal/login" });
  });

  it("redirects a fake but well-formed cookie", async () => {
    cookieJar.customer = FAKE_TOKEN;
    await expect(requireCustomer()).rejects.toMatchObject({ url: "/portal/login" });
  });

  it("redirects a malformed cookie", async () => {
    cookieJar.customer = "not-a-token";
    await expect(requireCustomer()).rejects.toMatchObject({ url: "/portal/login" });
  });

  it("redirects an expired customer session", async () => {
    const { token } = await customerSession();
    await CustomerSession.updateOne({ sessionToken: token }, { expiresAt: new Date(Date.now() - 1000) });
    cookieJar.customer = token;
    await expect(requireCustomer()).rejects.toMatchObject({ url: "/portal/login" });
  });

  it("returns the signed-in customer for a valid session", async () => {
    const { customer, token } = await customerSession();
    cookieJar.customer = token;
    await expect(requireCustomer()).resolves.toMatchObject({ id: customer._id.toString() });
  });
});

describe("staff and customer sessions stay separate", () => {
  it("a valid CUSTOMER session in the staff cookie slot satisfies no staff or admin guard", async () => {
    const { token } = await customerSession();
    cookieJar.staff = token;
    await expect(requireUser()).rejects.toMatchObject({ url: "/login" });
    await expect(requireRole(ADMIN_ONLY)).rejects.toMatchObject({ url: "/login" });
  });

  it("a valid STAFF session (even an admin's) in the customer cookie slot satisfies no portal guard", async () => {
    const { token } = await staffSession("admin");
    cookieJar.customer = token;
    await expect(requireCustomer()).rejects.toMatchObject({ url: "/portal/login" });
  });

  it("with both cookies present, each guard reads only its own cookie", async () => {
    const staff = await staffSession("admin");
    const customer = await customerSession();
    cookieJar.staff = staff.token;
    cookieJar.customer = customer.token;
    await expect(requireRole(ADMIN_ONLY)).resolves.toMatchObject({ role: "admin" });
    await expect(requireCustomer()).resolves.toMatchObject({ id: customer.customer._id.toString() });

    cookieJar.staff = customer.token; // swapped
    cookieJar.customer = staff.token;
    await expect(requireRole(ADMIN_ONLY)).rejects.toBeInstanceOf(signals.RedirectSignal);
    await expect(requireCustomer()).rejects.toBeInstanceOf(signals.RedirectSignal);
  });
});
