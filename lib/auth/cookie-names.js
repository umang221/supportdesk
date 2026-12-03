/**
 * Session cookie names, in one dependency-free module. Kept separate from
 * lib/auth/session.js and lib/portal/current-customer.js because those import
 * the database layer, which proxy.js (the optimistic route gate) must never
 * pull in. Both modules re-export these names, so every existing importer
 * keeps working and the strings live in exactly one place.
 */
export const SESSION_COOKIE_NAME = "sd_session";
export const CUSTOMER_SESSION_COOKIE_NAME = "sd_customer_session";
