import { AppShell } from "@/components/layout/AppShell";
import { UserMenu } from "@/components/layout/UserMenu";
import { AgentWorkspace } from "@/components/tickets/AgentWorkspace";
import { getCurrentUser } from "@/lib/auth/session";
import { normalizeTicketParam } from "@/lib/utils/ticket-url";

export const metadata = {
  title: "Tickets · SupportDesk",
};

export default async function TicketsPage({ searchParams }) {
  const user = await getCurrentUser();
  // `?ticket=ID` deep link — only used to seed the client workspace's first
  // render; after that the client keeps the URL in sync itself (see
  // AgentWorkspace). The id is never trusted here: the API authorizes it.
  const initialTicketId = normalizeTicketParam((await searchParams).ticket);

  // Computed once per request on the server and passed down as the initial
  // clock value for AgentWorkspace, so the first client render (hydration)
  // reuses this exact number instead of calling Date.now() again — see the
  // note on AgentWorkspace's `now` state for why that matters. This is a
  // Server Component page function invoked once per request, not a
  // re-rendering client component, so the purity rule's concern (an impure
  // call producing different output across re-renders) doesn't apply here.
  // eslint-disable-next-line react-hooks/purity
  const initialNow = Date.now();

  return (
    <AppShell activeHref="/tickets" user={user} sidebarFooter={<UserMenu user={user} />}>
      <AgentWorkspace initialNow={initialNow} initialTicketId={initialTicketId} />
    </AppShell>
  );
}
