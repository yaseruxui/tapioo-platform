/** The 28 employee permissions (spec §4.12). */
export const PERMISSIONS = {
  surveys: [
    "survey.create.basic",
    "survey.create.email",
    "survey.create.google",
    "survey.levels.edit",
    "survey.scoring.edit",
    "survey.launch",
    "survey.results.view",
    "survey.results.revealPersonalData",
    "survey.analytics.view",
    "survey.aiReport.run",
    "survey.replies.manage",
    "survey.replies.generate",
    "survey.replies.publish",
    "survey.replies.editPrompt",
    "survey.replies.autoReplySettings",
  ],
  stands: ["stand.view", "stand.url.edit", "stand.analytics.view"],
  alerts: ["alert.create", "alert.view", "alert.edit"],
  complaints: [
    "complaint.view",
    "complaint.open",
    "complaint.status.update",
    "complaint.comment.followUp",
    "complaint.close",
    "complaint.reopen",
    "complaint.comment.text",
  ],
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS][number];
export const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS).flat();

export type ResourceType = "survey" | "stand" | "alert" | "complaintSurvey";

/** A grant gives permissions on specific resources, or on ALL (including future ones). */
export interface Grant {
  resourceType: ResourceType;
  resourceId: string | "ALL";
  permissions: readonly Permission[];
}

export interface Actor {
  role: "owner" | "employee";
  grants: readonly Grant[];
}

/** Owners can do everything; employees need a matching grant. */
export function can(
  actor: Actor,
  permission: Permission,
  resource: { type: ResourceType; id: string },
): boolean {
  if (actor.role === "owner") return true;
  return actor.grants.some(
    (g) =>
      g.resourceType === resource.type &&
      (g.resourceId === "ALL" || g.resourceId === resource.id) &&
      g.permissions.includes(permission),
  );
}
