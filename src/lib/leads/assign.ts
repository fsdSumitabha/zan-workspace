import { Types } from "mongoose"
import type { AuthUser } from "@/lib/auth/getUserFromRequest"
import type { RegionCode } from "@/lib/region"
import { ENTITY_TYPE } from "@/constants/entityTypes"
import { EVENT_CODE } from "@/constants/eventTypes"
import { LEAD_ASSIGNEE_ROLES } from "@/constants/leadAssignRoles"
import { USER_ROLE_META, type UserRole } from "@/constants/userRoles"
import { parseObjectId } from "@/lib/lead-sources/access"
import { logBulkChanges } from "@/lib/lead-sources/audit"
import { LeadSourceError } from "@/lib/lead-sources/http"
import { emitNotification } from "@/lib/notifications/emit"
import Lead from "@/models/Lead"
import User from "@/models/User"
import type { AssignLeadsResult, LeadAssigneeOption, LeadAssignment, LeadPersonRef } from "@/types/lead"

/**
 * Giving leads to the person who works them. See docs/lead-assignment.md.
 *
 * One function serves both places. The Assign leads page sends up to 200
 * leads. The lead page sends one. Reassigning is the same call with another
 * person. The lead source bulk assign (src/lib/lead-sources/mutations.ts)
 * works the same way.
 *
 * The rules:
 *
 *   - Only leads the caller can see change: in their regions, not deleted.
 *     Any other id is skipped, and the answer does not say why.
 *   - The person must be active, have a role in LEAD_ASSIGNEE_ROLES, and
 *     hold every region of the leads. Otherwise a US lead could go to
 *     someone who can never open it.
 *   - A lead already with that person is left alone. It counts as unchanged.
 *   - Each write repeats the owner it read. A lead that another manager
 *     reassigned in between is left alone. It counts as skipped.
 *
 * ONE notification goes out for the whole selection, like the import:
 * "Robin assigned 12 leads to Asha Rao". It goes to the people in the rule
 * for 1040 (the same people as a new lead, so every BDE), plus the new
 * person and everyone the leads were taken from.
 */

export const ASSIGN_MAX = 200

interface LeadDoc {
    _id: Types.ObjectId
    name: string
    region?: RegionCode
    assignedTo?: Types.ObjectId | null
}

interface Assignee {
    _id: Types.ObjectId
    name: string
    role: number
}

function parseIds(raw: unknown): Types.ObjectId[] {
    if (!Array.isArray(raw) || raw.length === 0) {
        throw new LeadSourceError("Select at least one lead.", 400)
    }
    if (raw.length > ASSIGN_MAX) {
        throw new LeadSourceError(`Select at most ${ASSIGN_MAX} leads at a time.`, 400)
    }
    return [...new Set(raw.map(String))].map((id) => parseObjectId(id, "lead id"))
}

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
    const map = new Map<string, T[]>()
    for (const item of items) {
        const k = key(item)
        map.set(k, [...(map.get(k) ?? []), item])
    }
    return map
}

/** "Business Development Executive or US Sales Agent", from the role list. */
function assigneeRoleNames(): string {
    return LEAD_ASSIGNEE_ROLES.map((r) => USER_ROLE_META[r as UserRole]?.label ?? `role ${r}`).join(" or ")
}

/**
 * The person leads are being given to, checked.
 *
 * The User query is region-scoped for the caller as well. So a manager
 * cannot pick someone outside their own regions either.
 */
export async function resolveLeadAssignee(rawId: unknown, regions: RegionCode[]): Promise<Assignee> {
    const _id = parseObjectId(rawId, "person")

    const user = await User.findOne({
        _id,
        isActive: true,
        role: { $in: LEAD_ASSIGNEE_ROLES },
        // In $and so it cannot collide with the region scope's own
        // condition on the same `regions` field.
        ...(regions.length > 0 ? { $and: [{ regions: { $all: regions } }] } : {}),
    })
        .select("_id name role")
        .lean<Assignee>()

    if (!user) {
        throw new LeadSourceError(
            `That person cannot take these leads. They must be an active ${assigneeRoleNames()}` +
                (regions.length > 0 ? ` who covers ${regions.join(" and ")}.` : "."),
            400,
            { field: "assignedTo" }
        )
    }

    return user
}

export async function assignLeads(user: AuthUser, body: Record<string, unknown>): Promise<AssignLeadsResult> {
    const ids = parseIds(body.ids)

    // Only what the caller can see. The region scope and the soft-delete
    // filter come from the plugins. Every write below uses these ids and
    // nothing else from the request.
    const docs = await Lead.find({ _id: { $in: ids } })
        .select("_id name region assignedTo")
        .lean<LeadDoc[]>()

    if (docs.length === 0) {
        throw new LeadSourceError("None of the selected leads can be assigned.", 404)
    }

    // In the order the person selected them, so the notification names the
    // first leads they saw.
    const order = new Map(ids.map((id, i) => [String(id), i]))
    docs.sort((a, b) => (order.get(String(a._id)) ?? 0) - (order.get(String(b._id)) ?? 0))

    const regions = [...new Set(docs.map((d) => d.region).filter((r): r is RegionCode => !!r))]
    const target = await resolveLeadAssignee(body.assignedTo, regions)
    const targetKey = String(target._id)

    const toChange = docs.filter((d) => String(d.assignedTo ?? "") !== targetKey)
    const now = new Date()
    const actor = new Types.ObjectId(user.id)

    // One write per previous owner, so each write can repeat the owner it
    // read. softDeletePlugin does not hook updateMany, so `deletedAt: null`
    // is written out. The region scope does hook it.
    for (const [fromKey, group] of groupBy(toChange, (d) => String(d.assignedTo ?? ""))) {
        await Lead.updateMany(
            {
                _id: { $in: group.map((d) => d._id) },
                deletedAt: null,
                assignedTo: fromKey ? new Types.ObjectId(fromKey) : null,
            },
            { $set: { assignedTo: target._id, assignedAt: now, assignedBy: actor } }
        )
    }

    // The leads this request moved: the ones that now carry its own time
    // and name. A lead someone else changed in between does not.
    const after =
        toChange.length > 0
            ? await Lead.find({
                  _id: { $in: toChange.map((d) => d._id) },
                  assignedTo: target._id,
                  assignedAt: now,
                  assignedBy: actor,
              })
                  .select("_id assignedTo")
                  .lean<Array<{ _id: Types.ObjectId; assignedTo: Types.ObjectId }>>()
            : []
    const movedIds = new Set(after.map((d) => String(d._id)))
    const moved = toChange.filter((d) => movedIds.has(String(d._id)))

    // updateMany reaches neither the audit plugin nor the audited helpers.
    // One `assignedTo` row per moved lead, old person to new, in the
    // caller's name. Only `assignedTo` is passed, so a change someone else
    // made to another field in between is not logged as theirs.
    await logBulkChanges(
        Lead,
        ENTITY_TYPE.LEAD,
        moved.map((d) => ({ _id: d._id, assignedTo: d.assignedTo ?? null })),
        after.map((d) => ({ _id: d._id, assignedTo: d.assignedTo })),
        user.id
    )

    if (moved.length > 0) await notifyAssigned(user, target, moved)

    return {
        updated: moved.length,
        unchanged: docs.length - toChange.length,
        skipped: ids.length - docs.length + (toChange.length - moved.length),
        assignee: { _id: targetKey, name: target.name },
    }
}

/** The one notification for a whole selection. emitNotification never throws. */
async function notifyAssigned(user: AuthUser, target: Assignee, moved: LeadDoc[]): Promise<void> {
    // How many leads came from each previous owner. Most first.
    const fromCount = new Map<string, number>()
    for (const d of moved) {
        if (!d.assignedTo) continue
        const key = String(d.assignedTo)
        fromCount.set(key, (fromCount.get(key) ?? 0) + 1)
    }
    const people = await readPeople([...fromCount.keys()])
    const from = [...fromCount]
        .map(([id, count]) => ({ _id: id, name: people.get(id)?.name ?? "someone", count }))
        .sort((a, b) => b.count - a.count)

    // Only previous owners who can still log in are told. Moving leads away
    // from a person who left is the usual reassign, and their old browser
    // must not get lead names. The rule's own roles are filtered the same
    // way, in resolveRecipients.
    const toldFrom = [...fromCount.keys()].filter((id) => people.get(id)?.active)

    await emitNotification({
        type: EVENT_CODE.LEADS_ASSIGNED,
        // The event is about one person getting leads, like an import is
        // about one sheet. The bell opens the url, not this.
        entityType: ENTITY_TYPE.USER,
        entityId: target._id,
        actor: { id: user.id, name: user.name, role: user.role },
        payload: {
            count: moved.length,
            assignee: { _id: target._id, name: target.name },
            // Only the first two are named in the text.
            leads: moved.slice(0, 2).map((d) => ({ _id: d._id, name: d.name })),
            from,
        },
        // The rule for 1040 holds only some roles. The new person and the
        // previous ones hear about it whatever their role. The new person is
        // always active: resolveLeadAssignee checked. The actor is removed
        // later, in resolveRecipients.
        extraRecipients: [String(target._id), ...toldFrom],
    })
}

const OBJECT_ID = /^[a-f0-9]{24}$/i

/**
 * People by id: name, role, and whether they can still log in.
 *
 * Read from the collection directly, past the region scope and the
 * soft-delete filter. A person who left may be turned off or deleted, and
 * their name must still show next to the leads they held. Only people
 * named on leads the caller can already see are read here.
 */
export async function readPeople(ids: unknown[]): Promise<Map<string, LeadPersonRef>> {
    const unique = [...new Set(ids.filter(Boolean).map(String))].filter((id) => OBJECT_ID.test(id))
    if (unique.length === 0) return new Map()

    const docs = await User.collection
        .find(
            { _id: { $in: unique.map((id) => new Types.ObjectId(id)) } },
            { projection: { name: 1, role: 1, isActive: 1, deletedAt: 1 } }
        )
        .toArray()

    return new Map(
        docs.map((d) => [
            String(d._id),
            {
                _id: String(d._id),
                name: typeof d.name === "string" && d.name.trim() ? d.name : "Unnamed",
                role: Number(d.role),
                active: d.isActive !== false && !d.deletedAt,
            },
        ])
    )
}

/** For an id whose user row is gone. */
function unknownPerson(id: unknown): LeadPersonRef {
    return { _id: String(id), name: "Unknown person", role: 0, active: false }
}

/** Adds `assignee` to each lead of a list page. One read for the whole page. */
export async function withAssignees<T extends { assignedTo?: unknown }>(
    leads: T[]
): Promise<Array<T & { assignee: LeadPersonRef | null }>> {
    const people = await readPeople(leads.map((l) => l.assignedTo))
    return leads.map((l) => ({
        ...l,
        assignee: l.assignedTo ? (people.get(String(l.assignedTo)) ?? unknownPerson(l.assignedTo)) : null,
    }))
}

/** Who works a lead, for the lead page. Null when nobody does yet. */
export async function describeAssignment(lead: {
    assignedTo?: unknown
    assignedBy?: unknown
    assignedAt?: Date | string | null
}): Promise<LeadAssignment | null> {
    if (!lead.assignedTo) return null

    const people = await readPeople([lead.assignedTo, lead.assignedBy])
    return {
        to: people.get(String(lead.assignedTo)) ?? unknownPerson(lead.assignedTo),
        by: lead.assignedBy ? (people.get(String(lead.assignedBy)) ?? null) : null,
        at: lead.assignedAt ? new Date(lead.assignedAt).toISOString() : null,
    }
}

/**
 * People for the assign dialog and for the person filter.
 *
 * Always: everyone who can take leads in all of `regions`, or in any region
 * in view when `regions` is empty. With `holders`, also everyone who holds
 * a lead now, whatever their role, even a person who left. Then their leads
 * can be found and given to someone else.
 */
export async function listLeadAssignees(regions: RegionCode[], holders: boolean): Promise<LeadAssigneeOption[]> {
    const takers = await User.find({
        isActive: true,
        role: { $in: LEAD_ASSIGNEE_ROLES },
        ...(regions.length > 0 ? { $and: [{ regions: { $all: regions } }] } : {}),
    })
        .select("_id name role")
        .sort({ name: 1 })
        .limit(300)
        .lean<Assignee[]>()

    const options = new Map<string, LeadAssigneeOption>()
    for (const u of takers) {
        options.set(String(u._id), { _id: String(u._id), name: u.name, role: u.role, active: true, canTake: true })
    }

    if (holders) {
        // Region-scoped like every Lead query, so only holders of leads in view.
        const held: unknown[] = await Lead.distinct("assignedTo")
        const people = await readPeople(held.filter((id) => id && !options.has(String(id))))
        for (const person of people.values()) options.set(person._id, { ...person, canTake: false })
    }

    return [...options.values()].sort((a, b) => a.name.localeCompare(b.name))
}
