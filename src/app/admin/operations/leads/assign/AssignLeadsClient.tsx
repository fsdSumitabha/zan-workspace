"use client"

import Link from "next/link"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import clsx from "clsx"
import { toast } from "sonner"
import { ArrowLeft, Search, UserCheck, X } from "lucide-react"
import { useAuth } from "@/contexts/AuthContext"
import { canAssignLeads } from "@/constants/leadAssignRoles"
import { LEAD_STATUS_META } from "@/constants/leadStatus"
import { handleAuthError } from "@/lib/auth/handleAuthError"
import { usePagination } from "@/hooks/usePagination"
import AccessDenied from "@/components/admin/operations/AccessDenied"
import Pagination from "@/components/admin/operations/Pagination"
import StatusBadge from "@/components/admin/operations/StatusBadge"
import TimeAgo from "@/components/admin/operations/dayjs/TimeAgo"
import PhoneText from "@/components/phone/PhoneText"
import { FIELD } from "@/components/admin/operations/lead-sources/Dialog"
import AssignBar from "@/components/admin/operations/lead-assign/AssignBar"
import AssignLeadsDialog from "@/components/admin/operations/lead-assign/AssignLeadsDialog"
import AssigneeTag from "@/components/admin/operations/lead-assign/AssigneeTag"
import { LEADS_API, LEADS_PAGE, useLeadAssignees } from "@/components/admin/operations/lead-assign/api"
import type { Lead } from "@/types/lead"

const PAGE_SIZE = 50
const SEARCH_DELAY_MS = 300

/**
 * Assign leads in bulk. See docs/lead-assignment.md.
 *
 * Built like the Lead Sources list: tick rows, or the box at the top for the
 * whole page, then press "Assign to..." in the bar at the bottom. A new
 * filter or page clears the selection. So a selection never holds rows that
 * are no longer on screen.
 *
 * It starts on open leads that nobody works yet. The filters live in the
 * URL, so a link can open a filtered view. The import report links here
 * with ?import=<id>.
 *
 *   owner   none (default) | any | all | a person's id
 *   status  open (default) | all | a status code
 *   search  name, email or phone
 *   import  the leads of one sheet import
 */
export default function AssignLeadsClient() {
    const router = useRouter()
    const pathname = usePathname()
    const searchParams = useSearchParams()
    const { user, loading: authLoading } = useAuth()
    const allowed = canAssignLeads(user?.role)
    const { page, setPage } = usePagination()

    const owner = searchParams.get("owner") || "none"
    const status = searchParams.get("status") || "open"
    const search = searchParams.get("search") || ""
    const importId = searchParams.get("import") || ""

    const [rows, setRows] = useState<Lead[]>([])
    const [total, setTotal] = useState(0)
    const [pages, setPages] = useState(1)
    const [loading, setLoading] = useState(true)
    const [accessError, setAccessError] = useState<string | null>(null)
    const [selected, setSelected] = useState<Set<string>>(new Set())
    const [dialogOpen, setDialogOpen] = useState(false)

    // The person filter: everyone who can take leads, and everyone who
    // holds some now, so the leads of a person who left can be found.
    const { people } = useLeadAssignees({ holders: true, enabled: allowed })

    const query = useMemo(() => {
        const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) })
        if (owner !== "all") params.set("assignedTo", owner)
        if (status !== "all") params.set("status", status)
        if (search) params.set("search", search)
        if (importId) params.set("import", importId)
        return params.toString()
    }, [page, owner, status, search, importId])

    const requestId = useRef(0)

    const load = useCallback(async () => {
        const id = ++requestId.current
        setLoading(true)
        try {
            const res = await fetch(`${LEADS_API}?${query}`, { cache: "no-store" })
            const json = await res.json().catch(() => null)
            if (id !== requestId.current) return

            if (handleAuthError(res, json, router, (msg) => {
                setAccessError(msg)
                setRows([])
            })) return

            if (json?.success) {
                setAccessError(null)
                setRows(json.data)
                setTotal(json.pagination?.total ?? 0)
                setPages(Math.max(1, json.pagination?.pages ?? 1))
            } else {
                toast.error(json?.message || "Failed to load leads")
            }
        } catch {
            if (id === requestId.current) toast.error("Failed to load leads")
        } finally {
            if (id === requestId.current) setLoading(false)
        }
    }, [query, router])

    useEffect(() => {
        if (allowed) load()
    }, [load, allowed])

    // A new filter or page is a new list. A selection from the old one
    // would point at rows that are no longer on screen.
    useEffect(() => {
        setSelected(new Set())
    }, [query])

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape" && selected.size > 0 && !dialogOpen) setSelected(new Set())
        }
        document.addEventListener("keydown", onKey)
        return () => document.removeEventListener("keydown", onKey)
    }, [selected.size, dialogOpen])

    const setParams = useCallback(
        (patch: Record<string, string>) => {
            const params = new URLSearchParams(searchParams.toString())
            for (const [key, value] of Object.entries(patch)) {
                if (value) params.set(key, value)
                else params.delete(key)
            }
            params.delete("page")
            const qs = params.toString()
            router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false })
        },
        [searchParams, pathname, router]
    )

    // The search box writes to the URL after the person stops typing.
    const [searchText, setSearchText] = useState(search)
    useEffect(() => {
        setSearchText(search)
    }, [search])
    useEffect(() => {
        const next = searchText.trim()
        if (next === search) return
        const timer = setTimeout(() => setParams({ search: next }), SEARCH_DELAY_MS)
        return () => clearTimeout(timer)
    }, [searchText, search, setParams])

    const toggle = useCallback((id: string) => {
        setSelected((prev) => {
            const next = new Set(prev)
            if (next.has(id)) next.delete(id)
            else next.add(id)
            return next
        })
    }, [])

    const allOnPage = rows.length > 0 && rows.every((r) => selected.has(r._id))
    const someOnPage = rows.some((r) => selected.has(r._id))
    const selectedRows = rows.filter((r) => selected.has(r._id))
    const selectedRegions = [...new Set(selectedRows.map((r) => r.region).filter((r): r is string => !!r))]

    if (!authLoading && user && !allowed) {
        return <AccessDenied message="Only a manager or a digital marketer can assign leads." />
    }
    if (!loading && accessError) {
        return <AccessDenied message={accessError} />
    }

    const filtered = owner !== "none" || status !== "open" || Boolean(search) || Boolean(importId)
    const ownerKnown = ["none", "any", "all"].includes(owner) || people.some((p) => p._id === owner)

    return (
        // w-0 + min-w-full: the page fills its column but never widens it,
        // the same as the Lead Sources list.
        <div className="w-0 min-w-full space-y-3 pb-28">
            {/* Title */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600/10 text-teal-700 dark:text-teal-400">
                        <UserCheck className="h-5 w-5" />
                    </span>
                    <div>
                        <h1 className="text-lg font-semibold leading-tight text-neutral-900 dark:text-neutral-100">Assign leads</h1>
                        <p className="text-xs text-neutral-500 dark:text-neutral-400">
                            Tick the leads, then pick the person who works them.
                        </p>
                    </div>
                </div>
                <Link
                    href={LEADS_PAGE}
                    className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium text-neutral-600 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800"
                >
                    <ArrowLeft className="h-4 w-4" />
                    Leads
                </Link>
            </div>

            {importId && (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-100">
                    <span>Showing the leads of one import.</span>
                    <button
                        type="button"
                        onClick={() => setParams({ import: "" })}
                        className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-500/20"
                    >
                        <X className="h-3.5 w-3.5" />
                        Show all leads
                    </button>
                </div>
            )}

            {/* Filters */}
            <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-neutral-800 dark:bg-neutral-900 sm:grid-cols-3">
                <div>
                    <label htmlFor="assign-owner" className="mb-1 block text-xs font-medium uppercase tracking-wide text-neutral-600 dark:text-neutral-300">
                        Person
                    </label>
                    <select
                        id="assign-owner"
                        value={owner}
                        onChange={(e) => setParams({ owner: e.target.value === "none" ? "" : e.target.value })}
                        className={FIELD}
                    >
                        <option value="none">Not assigned yet</option>
                        <option value="any">Assigned to anyone</option>
                        <option value="all">Everyone</option>
                        {!ownerKnown && <option value={owner}>One person</option>}
                        {people.length > 0 && (
                            <optgroup label="Assigned to">
                                {people.map((p) => (
                                    <option key={p._id} value={p._id}>
                                        {p.name}
                                        {p.active ? "" : " (can no longer log in)"}
                                    </option>
                                ))}
                            </optgroup>
                        )}
                    </select>
                </div>
                <div>
                    <label htmlFor="assign-status" className="mb-1 block text-xs font-medium uppercase tracking-wide text-neutral-600 dark:text-neutral-300">
                        Stage
                    </label>
                    <select
                        id="assign-status"
                        value={status}
                        onChange={(e) => setParams({ status: e.target.value === "open" ? "" : e.target.value })}
                        className={FIELD}
                    >
                        <option value="open">Open leads</option>
                        <option value="all">Any stage</option>
                        {Object.entries(LEAD_STATUS_META).map(([code, meta]) => (
                            <option key={code} value={code}>
                                {meta.label}
                            </option>
                        ))}
                    </select>
                </div>
                <div>
                    <label htmlFor="assign-search" className="mb-1 block text-xs font-medium uppercase tracking-wide text-neutral-600 dark:text-neutral-300">
                        Find
                    </label>
                    <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                        <input
                            id="assign-search"
                            value={searchText}
                            onChange={(e) => setSearchText(e.target.value)}
                            placeholder="Name, email or phone"
                            className={clsx(FIELD, "pl-8")}
                        />
                    </div>
                </div>
            </div>

            {/* The list */}
            <div className="rounded-xl border border-slate-200 bg-white shadow-sm dark:border-neutral-800 dark:bg-neutral-900">
                <div className="flex items-center gap-2.5 border-b border-slate-200 px-3 py-2 text-xs text-neutral-500 dark:border-neutral-800 dark:text-neutral-400">
                    <input
                        type="checkbox"
                        checked={allOnPage}
                        ref={(el) => {
                            if (el) el.indeterminate = !allOnPage && someOnPage
                        }}
                        disabled={rows.length === 0}
                        onChange={() =>
                            setSelected((prev) => {
                                const next = new Set(prev)
                                if (allOnPage) rows.forEach((r) => next.delete(r._id))
                                else rows.forEach((r) => next.add(r._id))
                                return next
                            })
                        }
                        aria-label="Select every lead on this page"
                        className="h-4 w-4 cursor-pointer rounded accent-blue-600"
                    />
                    <span className="tabular-nums">
                        {loading ? "Loading..." : `${total} ${total === 1 ? "lead" : "leads"}`}
                        {!loading && pages > 1 && ` · page ${page} of ${pages}`}
                    </span>
                    {selected.size > 0 && (
                        <span className="ml-auto hidden text-blue-600 dark:text-blue-400 sm:inline">
                            Tap rows to add or remove them. Esc clears.
                        </span>
                    )}
                </div>

                {loading && <AssignRowsSkeleton bare />}

                {!loading && rows.length === 0 && (
                    <div className="px-6 py-12 text-center">
                        <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                            {filtered ? "No leads match" : "Every open lead has a person"}
                        </p>
                        <p className="mt-1 text-sm text-neutral-500 dark:text-neutral-400">
                            {filtered
                                ? "Change the filters or the search."
                                : "Pick \"Assigned to anyone\" to move leads from one person to another."}
                        </p>
                    </div>
                )}

                {!loading && rows.length > 0 && (
                    <ul className="divide-y divide-slate-100 dark:divide-neutral-800">
                        {rows.map((lead) => (
                            <LeadRow key={lead._id} lead={lead} selected={selected.has(lead._id)} onToggle={toggle} />
                        ))}
                    </ul>
                )}
            </div>

            {!loading && pages > 1 && <Pagination page={page} totalPages={pages} disabled={loading} onChange={setPage} />}

            <AssignBar count={selected.size} onAssign={() => setDialogOpen(true)} onClear={() => setSelected(new Set())} />

            {dialogOpen && (
                <AssignLeadsDialog
                    onClose={() => setDialogOpen(false)}
                    ids={[...selected]}
                    regions={selectedRegions}
                    onDone={() => {
                        setSelected(new Set())
                        load()
                    }}
                />
            )}
        </div>
    )
}

function LeadRow({ lead, selected, onToggle }: { lead: Lead; selected: boolean; onToggle: (id: string) => void }) {
    return (
        <li
            onClick={() => onToggle(lead._id)}
            className={clsx(
                "flex cursor-pointer items-start gap-3 px-3 py-2.5 transition",
                selected ? "bg-blue-50/80 dark:bg-blue-500/10" : "hover:bg-slate-50 dark:hover:bg-neutral-800/50"
            )}
        >
            <input
                type="checkbox"
                checked={selected}
                onChange={() => onToggle(lead._id)}
                onClick={(e) => e.stopPropagation()}
                aria-label={`Select ${lead.name}`}
                className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer rounded accent-blue-600"
            />
            <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {/* A new tab, so the selection here stays. */}
                    <Link
                        href={`${LEADS_PAGE}/${lead._id}`}
                        target="_blank"
                        rel="noopener"
                        onClick={(e) => e.stopPropagation()}
                        className="truncate font-medium text-neutral-900 hover:text-blue-600 hover:underline dark:text-neutral-100 dark:hover:text-blue-400"
                    >
                        {lead.name}
                    </Link>
                    <StatusBadge status={lead.status} meta={LEAD_STATUS_META} />
                    {lead.region && <span className="text-[11px] font-medium text-neutral-500">{lead.region}</span>}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                    <PhoneText phone={lead.phone} />
                    <span aria-hidden>·</span>
                    <span className="max-w-[12rem] truncate">{lead.source}</span>
                    <span aria-hidden>·</span>
                    <TimeAgo date={lead.createdAt} />
                </div>
            </div>
            <div className="shrink-0 pt-0.5">
                {lead.assignee ? (
                    <AssigneeTag person={lead.assignee} />
                ) : (
                    <span className="text-[11px] text-neutral-400 dark:text-neutral-500">Not assigned</span>
                )}
            </div>
        </li>
    )
}

export function AssignRowsSkeleton({ bare = false }: { bare?: boolean }) {
    const rows = (
        <div className="divide-y divide-slate-100 dark:divide-neutral-800">
            {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-3 py-3">
                    <div className="h-4 w-4 animate-pulse rounded bg-slate-200 dark:bg-neutral-800" />
                    <div className="flex-1 space-y-1.5">
                        <div className="h-3.5 w-40 animate-pulse rounded bg-slate-200 dark:bg-neutral-800" />
                        <div className="h-3 w-56 animate-pulse rounded bg-slate-100 dark:bg-neutral-800/70" />
                    </div>
                    <div className="h-4 w-20 animate-pulse rounded bg-slate-100 dark:bg-neutral-800/70" />
                </div>
            ))}
        </div>
    )
    if (bare) return rows
    return <div className="rounded-xl border border-slate-200 bg-white dark:border-neutral-800 dark:bg-neutral-900">{rows}</div>
}
