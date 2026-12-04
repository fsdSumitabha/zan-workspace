import clsx from "clsx"
import { UserCheck, UserX } from "lucide-react"
import type { LeadPersonRef } from "@/types/lead"

/**
 * Who works a lead, as a small tag. Used on the lead cards of the leads list
 * and on the rows of the Assign leads page.
 *
 * A person who can no longer log in is shown in amber. A manager then sees
 * that the lead needs someone new.
 */
export default function AssigneeTag({ person, className }: { person: LeadPersonRef | null | undefined; className?: string }) {
    if (!person) return null

    const Icon = person.active ? UserCheck : UserX

    return (
        <span
            title={person.active ? `Assigned to ${person.name}` : `Assigned to ${person.name}, who can no longer log in`}
            className={clsx(
                "inline-flex max-w-[12rem] items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1",
                person.active
                    ? "bg-teal-50 text-teal-800 ring-teal-200 dark:bg-teal-500/10 dark:text-teal-300 dark:ring-teal-500/30"
                    : "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
                className
            )}
        >
            <Icon className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">{person.name}</span>
        </span>
    )
}
