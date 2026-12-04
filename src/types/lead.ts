import { LeadStatus } from "@/constants/leadStatus"
import { UserRole } from "@/constants/userRoles"

export interface Lead {
    _id: string
    name: string
    email?: string
    phone: string
    source: string

    status: LeadStatus

    /** Sales region code: "IN", "US" or "AE". */
    region?: string

    /** The id of the person who works the lead. */
    assignedTo?: string
    assignedAt?: string
    assignedBy?: string
    /** That person's name. The leads list adds it. */
    assignee?: LeadPersonRef | null
    convertedClientId?: string

    createdAt: string
    updatedAt: string

    lastInteractionAt?: string
    lastInteractionId?: string
    createdBy?: {
        _id: string
        name: string
        email: string
        role: UserRole
    }
}

/** A person named on a lead: who it is assigned to, or who assigned it. */
export interface LeadPersonRef {
    _id: string
    name: string
    role: number
    /** false when the account is turned off or deleted. */
    active: boolean
}

/** Who works a lead, shown on the lead page. See docs/lead-assignment.md. */
export interface LeadAssignment {
    to: LeadPersonRef
    /** Null on leads assigned before 2026-12-01. */
    by: LeadPersonRef | null
    /** ISO time. Null on leads assigned before 2026-12-01. */
    at: string | null
}

/** A person in the assign dialog or in the person filter. */
export interface LeadAssigneeOption extends LeadPersonRef {
    /** Can be given leads now. false for someone who only holds old leads. */
    canTake: boolean
}

/** The answer of POST /api/admin/operations/leads/assign. */
export interface AssignLeadsResult {
    /** Leads that moved to the person. */
    updated: number
    /** Leads that were already with the person. */
    unchanged: number
    /** Leads the caller cannot see, and leads someone else changed first. */
    skipped: number
    assignee: { _id: string; name: string }
}