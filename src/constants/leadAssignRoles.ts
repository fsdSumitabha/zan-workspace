/**
 * Who can assign leads, and who leads can be assigned to. Existing roles
 * only. See USER_ROLE_META.
 *
 * Edit the lists here. The API routes, the page guard in src/proxy.ts and
 * the buttons all read them, so nothing else needs to change.
 *
 * Who can SEE a lead does not change. Everyone who could open a lead before
 * can still open it. They see who it is assigned to. They cannot change it.
 *
 * Region still applies on top. A US Leads Manager assigns US leads only,
 * and only to people who hold the US region.
 *
 * See docs/lead-assignment.md.
 */
export const LEAD_ASSIGN_ROLES = {
    /**
     * Assign and reassign leads: one lead on its own page, or many on the
     * Assign leads page.
     *
     * 10 Admin, 15 Operations Manager, 50 Digital Marketer.
     * 45 and 69 US Leads Manager, because they manage leads in the other
     * lead lists too (the lead import and lead sources).
     */
    ASSIGN: [10, 15, 45, 50, 69],

    /**
     * The people a lead can be assigned to.
     *
     * 60 Business Development Executive.
     * 65 US Sales Agent, the same job for the US region.
     */
    ASSIGNEE: [60, 65],
} as const

export const LEAD_ASSIGNER_ROLES: number[] = [...LEAD_ASSIGN_ROLES.ASSIGN]

export const LEAD_ASSIGNEE_ROLES: number[] = [...LEAD_ASSIGN_ROLES.ASSIGNEE]

export function canAssignLeads(role: number | null | undefined): boolean {
    return role != null && LEAD_ASSIGNER_ROLES.includes(role)
}

/** Can be given leads. Such a person gets a "My leads" button on the leads list. */
export function canTakeLeads(role: number | null | undefined): boolean {
    return role != null && LEAD_ASSIGNEE_ROLES.includes(role)
}
