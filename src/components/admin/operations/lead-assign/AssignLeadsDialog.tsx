"use client"

import { useState } from "react"
import { toast } from "sonner"
import Dialog, { BUTTON_PRIMARY, BUTTON_QUIET, FIELD } from "@/components/admin/operations/lead-sources/Dialog"
import { roleLabel } from "@/components/admin/operations/lead-sources/AssigneeSelect"
import type { AssignLeadsResult } from "@/types/lead"
import { assignedMessage, assignLeadsRequest, useLeadAssignees } from "./api"

/**
 * Pick the person, then save. The Assign leads page opens it for the
 * selected rows. The lead page opens it for one lead.
 *
 * Only people who can take leads in every region of the leads are listed.
 * The server applies the same rule.
 */
export default function AssignLeadsDialog({
    onClose,
    ids,
    regions,
    currentId,
    onDone,
}: {
    onClose: () => void
    ids: string[]
    regions: string[]
    /** The lead's person now, for a single lead. Listed, but cannot be picked. */
    currentId?: string
    onDone: (result: AssignLeadsResult) => void
}) {
    const { people, loading, error } = useLeadAssignees({ regions })
    const [userId, setUserId] = useState("")
    const [saving, setSaving] = useState(false)

    const choices = people.filter((p) => p.canTake)

    const save = async () => {
        if (!userId) return
        setSaving(true)
        try {
            const result = await assignLeadsRequest(ids, userId)
            toast.success(assignedMessage(result))
            onDone(result)
            onClose()
        } catch (e) {
            toast.error(e instanceof Error ? e.message : "Failed to assign")
        } finally {
            setSaving(false)
        }
    }

    const title = currentId
        ? "Reassign this lead"
        : ids.length === 1
          ? "Assign this lead"
          : `Assign ${ids.length} leads`

    return (
        <Dialog
            open
            onClose={onClose}
            title={title}
            description={
                regions.length > 1
                    ? `These leads are in ${regions.join(" and ")}. Only people who cover all of them are listed.`
                    : `Only people who can take leads${regions[0] ? ` in ${regions[0]}` : ""} are listed.`
            }
            footer={
                <>
                    <button type="button" onClick={onClose} className={BUTTON_QUIET}>
                        Cancel
                    </button>
                    <button type="button" onClick={save} disabled={saving || !userId} className={BUTTON_PRIMARY}>
                        {saving ? "Saving..." : "Assign"}
                    </button>
                </>
            }
        >
            <div>
                <label htmlFor="assign-person" className="mb-1 block text-sm text-neutral-600 dark:text-neutral-300">
                    Assign to
                </label>
                <select
                    id="assign-person"
                    value={userId}
                    disabled={loading}
                    onChange={(e) => setUserId(e.target.value)}
                    className={FIELD}
                >
                    <option value="">{loading ? "Loading people..." : "Pick a person"}</option>
                    {choices.map((p) => (
                        <option key={p._id} value={p._id} disabled={p._id === currentId}>
                            {p.name} ({roleLabel(p.role)}){p._id === currentId ? ", has it now" : ""}
                        </option>
                    ))}
                </select>
                {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
                {!loading && !error && choices.length === 0 && (
                    <p className="mt-1 text-xs text-neutral-500">
                        Nobody who can take leads covers {regions.join(" and ") || "this region"}.
                    </p>
                )}
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
                One notification goes to the team, to this person, and to anyone the leads are taken from.
            </p>
        </Dialog>
    )
}
