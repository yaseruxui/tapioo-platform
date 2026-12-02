import type { Permission } from "./permissions.js";

export const COMPLAINT_STATUSES = ["open", "pending", "resolved", "closed"] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

/** Allowed moves on the board (spec §4.9). Reopening sends a resolved or closed complaint back to open. */
const MOVES: Record<ComplaintStatus, readonly ComplaintStatus[]> = {
  open: ["pending", "resolved", "closed"],
  pending: ["open", "resolved", "closed"],
  resolved: ["open", "closed"],
  closed: ["open"],
};

export const canMoveComplaint = (from: ComplaintStatus, to: ComplaintStatus) => MOVES[from].includes(to);

/** The permission a move needs. */
export function complaintMovePermission(from: ComplaintStatus, to: ComplaintStatus): Permission {
  if (to === "closed") return "complaint.close";
  if (to === "open" && (from === "resolved" || from === "closed")) return "complaint.reopen";
  return "complaint.status.update";
}

/** Should a new result open a complaint automatically? */
export const opensComplaint = (score: number | null, threshold: number | null | undefined) =>
  score !== null && threshold !== null && threshold !== undefined && score <= threshold;
