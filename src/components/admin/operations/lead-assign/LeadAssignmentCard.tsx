"use client"

import { useState } from "react"
import { UserCheck, UserX } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { canAssignLeads } from "@/constants/leadAssignRoles"
import { roleLabel } from "@/components/admin/operations/lead-sources/AssigneeSelect"
import TimeAgo from "@/components/admin/operations/dayjs/TimeAgo"
import type { LeadAssignment } from "@/types/lead"
import AssignLeadsDialog from "./AssignLeadsDialog"

/**
 * Who works this lead. One thin line on the lead page, under the ad source.
 *
 * Everyone who can open the lead sees it. Only the roles in
 * LEAD_ASSIGN_ROLES.ASSIGN get the Assign or Reassign button.
 */
export default function LeadAssignmentCard({
    leadId,
    region,
    assignment,
    onChanged,
}: {
    leadId: string
    region?: string
    assignment: LeadAssignment | null
    onChanged: () => void
}) {
    const { user } = useAuth()
    const canAssign = canAssignLeads(user?.role)
    const [open, setOpen] = useState(false)

    const to = assignment?.to
    const Icon = to && !to.active ? UserX : UserCheck

    return (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-neutral-200 bg-white px-4 py-2.5 text-sm shadow-sm dark:rounded-xl dark:border-neutral-700 dark:bg-neutral-900">
            <Icon className={`h-4 w-4 shrink-0 ${to && !to.active ? "text-amber-500" : "text-teal-500"}`} aria-hidden />

            {to ? (
                <>
                    <span className="text-neutral-600 dark:text-neutral-300">Assigned to</span>
                    <span className="font-semibold text-neutral-900 dark:text-neutral-100">{to.name}</span>
                    {to.role > 0 && <span className="text-xs text-neutral-500">{roleLabel(to.role)}</span>}
                    {!to.active && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
                            Can no longer log in
                        </span>
                    )}
                    {(assignment?.by || assignment?.at) && (
                        <span className="text-xs text-neutral-500 dark:text-neutral-400">
                            {assignment.by && <>by {assignment.by.name}</>}
                            {assignment.by && assignment.at && " · "}
                            {assignment.at && <TimeAgo date={assignment.at} />}
                        </span>
                    )}
                </>
            ) : (
                <span className="text-neutral-500 dark:text-neutral-400">Not assigned to anyone yet</span>
            )}

            {canAssign && (
                <button
                    type="button"
                    onClick={() => setOpen(true)}
                    className="ml-auto rounded border border-blue-500/40 px-3 py-1 text-xs font-medium text-blue-600 transition hover:bg-blue-500/10 dark:text-blue-400"
                >
                    {to ? "Reassign" : "Assign"}
                </button>
            )}

            {open && (
                <AssignLeadsDialog
                    onClose={() => setOpen(false)}
                    ids={[leadId]}
                    regions={region ? [region] : []}
                    currentId={to?._id}
                    onDone={onChanged}
                />
            )}
        </div>
    )
}
