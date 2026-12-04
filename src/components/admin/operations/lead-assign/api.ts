"use client"

import { useEffect, useState } from "react"
import { send } from "@/components/admin/operations/lead-sources/api"
import type { AssignLeadsResult, LeadAssigneeOption } from "@/types/lead"

export const LEADS_API = "/api/admin/operations/leads"
export const LEADS_PAGE = "/admin/operations/leads"
export const ASSIGN_PAGE = "/admin/operations/leads/assign"

/**
 * People for the assign dialog or for the person filter.
 *
 *   regions  only people who hold all of them. Empty: any region in view.
 *   holders  also everyone who holds a lead now, even a person who left.
 *   enabled  false for anyone who cannot assign. Nothing is fetched then.
 */
export function useLeadAssignees({
    regions = [],
    holders = false,
    enabled = true,
}: {
    regions?: string[]
    holders?: boolean
    enabled?: boolean
}) {
    const key = [...regions].sort().join(",")
    const [people, setPeople] = useState<LeadAssigneeOption[]>([])
    const [loading, setLoading] = useState(enabled)
    const [error, setError] = useState<string | null>(null)

    useEffect(() => {
        if (!enabled) {
            setLoading(false)
            return
        }

        let cancelled = false
        setLoading(true)
        setError(null)

        const params = new URLSearchParams()
        if (key) params.set("regions", key)
        if (holders) params.set("holders", "1")

        send<LeadAssigneeOption[]>(`${LEADS_API}/assignees?${params.toString()}`, "GET")
            .then((data) => {
                if (!cancelled) setPeople(data)
            })
            .catch((e) => {
                if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load people")
            })
            .finally(() => {
                if (!cancelled) setLoading(false)
            })

        return () => {
            cancelled = true
        }
    }, [key, holders, enabled])

    return { people, loading, error }
}

export function assignLeadsRequest(ids: string[], assignedTo: string): Promise<AssignLeadsResult> {
    return send<AssignLeadsResult>(`${LEADS_API}/assign`, "POST", { ids, assignedTo })
}

function plural(n: number, word: string): string {
    return `${n} ${word}${n === 1 ? "" : "s"}`
}

/** "12 leads assigned to Asha Rao. 2 were already with Asha Rao." */
export function assignedMessage(result: AssignLeadsResult): string {
    const name = result.assignee.name
    const parts: string[] = []
    if (result.updated > 0) parts.push(`${plural(result.updated, "lead")} assigned to ${name}.`)
    if (result.unchanged > 0) {
        parts.push(`${result.unchanged} ${result.unchanged === 1 ? "was" : "were"} already with ${name}.`)
    }
    if (result.skipped > 0) {
        parts.push(`${result.skipped} skipped, because someone changed them first or you cannot see them.`)
    }
    return parts.join(" ") || "Nothing changed."
}
