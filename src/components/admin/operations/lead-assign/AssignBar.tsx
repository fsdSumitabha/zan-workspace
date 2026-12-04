"use client"

import { UserRoundPlus, X } from "lucide-react"

/**
 * The bar for the selected leads. It floats at the bottom of the screen,
 * above the phone navigation bar, while at least one lead is selected.
 * Same place and look as the lead source bulk bar.
 */
export default function AssignBar({
    count,
    onAssign,
    onClear,
}: {
    count: number
    onAssign: () => void
    onClear: () => void
}) {
    if (count === 0) return null

    return (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-[60] flex justify-center px-3 md:bottom-6">
            <div
                role="toolbar"
                aria-label="Actions for the selected leads"
                className="pointer-events-auto flex max-w-full items-center gap-1 overflow-x-auto rounded-2xl bg-neutral-900 px-2 py-1.5 text-white shadow-2xl ring-1 ring-white/10 dark:bg-neutral-800"
            >
                <button
                    type="button"
                    onClick={onClear}
                    className="rounded-lg p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
                    aria-label="Clear the selection"
                >
                    <X className="h-4 w-4" />
                </button>
                <span className="whitespace-nowrap px-1.5 text-sm font-semibold tabular-nums">{count} selected</span>
                <span className="mx-1 h-5 w-px bg-white/20" aria-hidden="true" />
                <button
                    type="button"
                    onClick={onAssign}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-500"
                >
                    <UserRoundPlus className="h-4 w-4" />
                    Assign to...
                </button>
            </div>
        </div>
    )
}
