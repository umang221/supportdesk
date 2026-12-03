/**
 * Helpers for the agent workspace's `?ticket=ID` URL selection. Pure string
 * functions (no window/history access) so they can be unit-tested and used
 * from both the server page and the client workspace.
 */

const TICKET_PARAM = "ticket";
// Ticket ids are 24-char Mongo ObjectIds; anything much longer is not a real
// id, so it's rejected up front instead of being sent to the API.
const MAX_TICKET_ID_LENGTH = 64;

/**
 * Normalizes a raw `ticket` query value (string, array from Next's
 * `searchParams`, or anything else) into a trimmed id string, or null.
 */
export function normalizeTicketParam(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > MAX_TICKET_ID_LENGTH) return null;
  return trimmed;
}

/** Reads the selected ticket id from a query string like "?ticket=abc&x=1". */
export function readTicketIdFromSearch(search) {
  return normalizeTicketParam(new URLSearchParams(search ?? "").get(TICKET_PARAM));
}

/**
 * Returns "pathname?query#hash" with `ticket` set to `ticketId` (or removed
 * when `ticketId` is null), preserving every other query param and the hash.
 */
export function withTicketParam({ pathname, search = "", hash = "" }, ticketId) {
  const params = new URLSearchParams(search);
  if (ticketId) params.set(TICKET_PARAM, ticketId);
  else params.delete(TICKET_PARAM);
  const query = params.toString();
  return `${pathname}${query ? `?${query}` : ""}${hash}`;
}
