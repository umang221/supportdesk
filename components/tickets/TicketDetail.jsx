import { Button } from "@/components/ui/Button";
import { TicketDetailHeader } from "./TicketDetailHeader";
import { TicketCustomerPanel } from "./TicketCustomerPanel";
import { TicketAssignmentPanel } from "./TicketAssignmentPanel";
import { TicketMetaPanel } from "./TicketMetaPanel";
import { TicketAiPanel } from "./TicketAiPanel";
import { TicketConversation } from "./TicketConversation";
import { TicketComposer } from "./TicketComposer";
import { TicketDetailSkeleton } from "./TicketDetailSkeleton";

function EmptyState() {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-1 p-space-xl text-center">
      <p className="text-body-md font-medium text-text-primary">No ticket selected</p>
      <p className="text-body-sm text-text-tertiary">Choose a ticket from the queue to see its details.</p>
    </div>
  );
}

// Shown when a `?ticket=` deep link can't be resolved (missing, no access, or
// a failed lookup). The back button matters on mobile, where this renders in
// the full-screen overlay and would otherwise have no way out.
function UnavailableState({ message, onClose }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-space-xl text-center">
      <p className="text-body-md font-medium text-text-primary">Ticket unavailable</p>
      <p className="max-w-xs text-body-sm text-text-tertiary">{message}</p>
      {onClose ? (
        <Button variant="secondary" size="compact" onClick={onClose} className="xl:hidden">
          Back to queue
        </Button>
      ) : null}
    </div>
  );
}

/**
 * Right-hand work area: header (status/priority/SLA controls), customer and
 * assignment info, ticket metadata, the full conversation, and a reply/note
 * composer. `isLoading` shows a brief skeleton when switching tickets,
 * standing in for the network round-trip a real API-backed view would have.
 *
 * Status/priority/assignee edits and composed messages are lifted up to
 * AgentWorkspace, which calls their real API endpoints and passes back the
 * server's authoritative result (see AgentWorkspace's handleStatusChange/
 * handlePriorityChange/handleAssigneeChange/handleAddMessage).
 */
export function TicketDetail({
  ticket,
  customer,
  assignee,
  messages,
  isMessagesLoading,
  agentsById,
  assignableAgents,
  now,
  isLoading,
  error,
  onStatusChange,
  onPriorityChange,
  onAssigneeChange,
  onAddMessage,
  onClose,
  draftReply,
  onUseAsReply,
  unavailableMessage,
}) {
  if (isLoading) return <TicketDetailSkeleton />;
  if (!ticket && unavailableMessage) return <UnavailableState message={unavailableMessage} onClose={onClose} />;
  if (!ticket) return <EmptyState />;

  return (
    <div className="flex h-full flex-col">
      <TicketDetailHeader
        ticket={ticket}
        now={now}
        error={error}
        onStatusChange={onStatusChange}
        onPriorityChange={onPriorityChange}
        onClose={onClose}
      />

      <div className="min-h-0 flex-1 overflow-y-auto">
        <TicketCustomerPanel customer={customer} />
        <TicketAssignmentPanel
          assignee={assignee}
          team={ticket.team}
          agents={assignableAgents ?? []}
          assigneeId={ticket.assigneeId}
          onAssigneeChange={onAssigneeChange}
        />
        <TicketMetaPanel ticket={ticket} />
        <TicketAiPanel
          ticketId={ticket.id}
          currentPriority={ticket.priority}
          onApplyPriority={onPriorityChange}
          onUseAsReply={onUseAsReply}
        />
        {isMessagesLoading && messages.length === 0 ? (
          <p className="p-space-lg text-body-sm text-text-tertiary">Loading conversation…</p>
        ) : (
          <TicketConversation messages={messages} customer={customer} agentsById={agentsById} now={now} />
        )}
      </div>

      <TicketComposer
        key={draftReply?.token ?? "default"}
        ticketId={ticket.id}
        onSubmit={onAddMessage}
        draftReply={draftReply}
      />
    </div>
  );
}
