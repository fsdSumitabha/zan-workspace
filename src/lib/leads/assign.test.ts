import "../ad-tracking/testing/tsxPhoneFix"
import "../ad-tracking/testing/testEnv"
import test, { before, after, beforeEach } from "node:test"
import assert from "node:assert/strict"
import { Types } from "mongoose"

import { connectTestDb, disconnectTestDb, clearCollections, withoutRegionScope } from "@/lib/email/testing/db"
import { runWithRegionContext } from "@/lib/region-scope"
import type { AuthUser } from "@/lib/auth/getUserFromRequest"
import { EVENT_CODE } from "@/constants/eventTypes"
import { renderMessage } from "@/lib/notifications/render"
import ActivityLog from "@/models/ActivityLog"
import Lead from "@/models/Lead"
import Notification from "@/models/Notification"
import User from "@/models/User"
import { assignLeads, describeAssignment, listLeadAssignees, withAssignees } from "./assign"

/**
 * Lead assignment against a real MongoDB: the `_test` database only, see
 * src/lib/email/testing/db.ts. Run with `npm test`.
 *
 * Each notification test logs "`after` was called outside a request scope".
 * That is expected. Push is sent inside Next's after(), which needs a real
 * request. The in-app rows are saved before that, and those are checked.
 */

const MODELS = [Lead, User, ActivityLog, Notification]

const id = {
    manager: new Types.ObjectId(),
    usManager: new Types.ObjectId(),
    asha: new Types.ObjectId(),
    vikram: new Types.ObjectId(),
    gone: new Types.ObjectId(),
    usAgent: new Types.ObjectId(),
    accountant: new Types.ObjectId(),
    pm: new Types.ObjectId(),
}

const lead = {
    arjun: new Types.ObjectId(),
    neha: new Types.ObjectId(),
    ravi: new Types.ObjectId(),
    us: new Types.ObjectId(),
    deleted: new Types.ObjectId(),
}

const MANAGER: AuthUser = { id: id.manager.toString(), name: "Robin Sharma", role: 15, isActive: true, regions: ["IN"] }
const US_MANAGER: AuthUser = { id: id.usManager.toString(), name: "Uma Lee", role: 69, isActive: true, regions: ["US"] }

function inIndia<T>(fn: () => Promise<T>): Promise<T> {
    return runWithRegionContext({ regions: ["IN"], writeRegion: "IN" }, fn)
}

function person(_id: Types.ObjectId, name: string, role: number, regions: string[], isActive = true) {
    const now = new Date()
    return { _id, name, email: `${name.split(" ")[0].toLowerCase()}@zan.test`, role, regions, isActive, deletedAt: null, createdAt: now, updatedAt: now }
}

function leadRow(_id: Types.ObjectId, name: string, phone: string, region: string, extra: Record<string, unknown> = {}) {
    const now = new Date()
    return { _id, name, phone, source: "facebook", region, status: 10, deletedAt: null, createdAt: now, updatedAt: now, ...extra }
}

before(async () => {
    await connectTestDb()
    for (const model of MODELS) await model.createIndexes()
})

after(async () => {
    await disconnectTestDb()
})

beforeEach(async () => {
    await withoutRegionScope(() => clearCollections(MODELS))

    // Straight to the collections: no password hashing, no region stamping.
    await User.collection.insertMany([
        person(id.manager, "Robin Sharma", 15, ["IN"]),
        person(id.usManager, "Uma Lee", 69, ["US"]),
        person(id.asha, "Asha Rao", 60, ["IN"]),
        person(id.vikram, "Vikram Shah", 60, ["IN"]),
        person(id.gone, "Gone Person", 60, ["IN"], false),
        person(id.usAgent, "Sam Agent", 65, ["US"]),
        person(id.accountant, "Anil Accounts", 70, ["IN"]),
        person(id.pm, "Priya Projects", 30, ["IN"]),
    ])

    await Lead.collection.insertMany([
        leadRow(lead.arjun, "Arjun Mehta", "+919800000001", "IN"),
        leadRow(lead.neha, "Neha Gupta", "+919800000002", "IN"),
        leadRow(lead.ravi, "Ravi Kumar", "+919800000003", "IN", { assignedTo: id.vikram }),
        leadRow(lead.us, "Sam Lee", "+14155550101", "US"),
        leadRow(lead.deleted, "Old Lead", "+919800000005", "IN", { deletedAt: new Date() }),
    ])
})

test("assigns the leads the caller can see, skips the rest, and logs one row per lead", async () => {
    const result = await inIndia(() =>
        assignLeads(MANAGER, {
            ids: [lead.arjun, lead.neha, lead.ravi, lead.us, lead.deleted].map(String),
            assignedTo: String(id.asha),
        })
    )

    // The US lead is out of the manager's region. The deleted one is gone.
    assert.deepEqual(result, { updated: 3, unchanged: 0, skipped: 2, assignee: { _id: String(id.asha), name: "Asha Rao" } })

    await withoutRegionScope(async () => {
        const moved = await Lead.collection.find({ _id: { $in: [lead.arjun, lead.neha, lead.ravi] } }).toArray()
        for (const row of moved) {
            assert.equal(String(row.assignedTo), String(id.asha))
            assert.equal(String(row.assignedBy), String(id.manager))
            assert.ok(row.assignedAt instanceof Date)
        }

        const untouched = await Lead.collection.find({ _id: { $in: [lead.us, lead.deleted] } }).toArray()
        for (const row of untouched) assert.equal(row.assignedTo, undefined)

        // One `assignedTo` row per moved lead, in the manager's name.
        const logs = await ActivityLog.find({ entityType: 0 }).lean<Array<Record<string, unknown>>>()
        assert.equal(logs.length, 3)
        assert.ok(logs.every((l) => l.action === "assignedTo" && String(l.userId) === String(id.manager)))
        const ravi = logs.find((l) => String(l.entityId) === String(lead.ravi))
        assert.equal(ravi?.oldData, String(id.vikram))
        assert.equal(ravi?.newData, String(id.asha))
    })
})

test("one notification for the selection: every BDE, the new person and the old one, never the actor", async () => {
    await inIndia(() =>
        assignLeads(MANAGER, { ids: [lead.arjun, lead.neha, lead.ravi].map(String), assignedTo: String(id.asha) })
    )

    const rows = await Notification.find({ type: EVENT_CODE.LEADS_ASSIGNED }).lean<Array<Record<string, unknown>>>()

    // The rule for 1040 is roles 10, 30, 45 and 60 in the actor's regions:
    // Priya (30), Asha and Vikram (60). Gone Person is turned off. Robin
    // acted. Anil (70) is in no rule and held nothing.
    assert.deepEqual(
        rows.map((r) => String(r.recipient)).sort(),
        [id.asha, id.vikram, id.pm].map(String).sort()
    )

    const [first] = rows
    assert.equal(first.title, "Robin assigned 3 leads to Asha Rao")
    assert.equal(first.body, "Arjun Mehta, Neha Gupta and 1 more · 1 reassigned from Vikram Shah")
    assert.equal(first.url, `/admin/operations/leads?assignedTo=${id.asha}&sort=assigned`)
    assert.ok(rows.every((r) => r.title === first.title), "everyone reads the same text")
})

test("reassigning one lead names the lead and the person it was taken from", async () => {
    await inIndia(() => assignLeads(MANAGER, { ids: [String(lead.ravi)], assignedTo: String(id.asha) }))

    const row = await Notification.findOne({ type: EVENT_CODE.LEADS_ASSIGNED }).lean<Record<string, unknown>>()
    assert.equal(row?.title, "Robin assigned Ravi Kumar to Asha Rao")
    assert.equal(row?.body, "Reassigned from Vikram Shah")
    assert.equal(row?.url, `/admin/operations/leads/${lead.ravi}`)
})

test("moving leads from a person who left does not notify that person", async () => {
    await withoutRegionScope(() =>
        Lead.collection.updateOne({ _id: lead.neha }, { $set: { assignedTo: id.gone } })
    )

    await inIndia(() => assignLeads(MANAGER, { ids: [String(lead.neha)], assignedTo: String(id.asha) }))

    const rows = await Notification.find({ type: EVENT_CODE.LEADS_ASSIGNED }).lean<Array<Record<string, unknown>>>()
    assert.deepEqual(rows.map((r) => String(r.recipient)).sort(), [id.asha, id.vikram, id.pm].map(String).sort())
    assert.equal(rows[0].body, "Reassigned from Gone Person")
})

test("a lead already with the person is unchanged, and nobody is notified", async () => {
    await inIndia(() => assignLeads(MANAGER, { ids: [String(lead.arjun)], assignedTo: String(id.asha) }))
    await Notification.deleteMany({})

    const again = await inIndia(() =>
        assignLeads(MANAGER, { ids: [String(lead.arjun)], assignedTo: String(id.asha) })
    )

    assert.deepEqual(again, { updated: 0, unchanged: 1, skipped: 0, assignee: { _id: String(id.asha), name: "Asha Rao" } })
    assert.equal(await Notification.countDocuments({}), 0)
})

test("refuses a person who cannot take the leads, and changes nothing", async () => {
    // Anil is an accountant. Gone Person is turned off. Sam covers the US only.
    for (const who of [id.accountant, id.gone, id.usAgent]) {
        await assert.rejects(
            inIndia(() => assignLeads(MANAGER, { ids: [String(lead.arjun)], assignedTo: String(who) })),
            (error: { statusCode?: number; message?: string; field?: string }) => {
                assert.equal(error.statusCode, 400)
                assert.equal(error.field, "assignedTo")
                assert.match(error.message ?? "", /cannot take these leads/)
                assert.match(error.message ?? "", /Business Development Executive or US Sales Agent who covers IN/)
                return true
            }
        )
    }

    const arjun = await withoutRegionScope(() => Lead.collection.findOne({ _id: lead.arjun }))
    assert.equal(arjun?.assignedTo, undefined)
})

test("refuses bad requests", async () => {
    const to = String(id.asha)
    const refused = (body: Record<string, unknown>, pattern: RegExp, status = 400) =>
        assert.rejects(inIndia(() => assignLeads(MANAGER, body)), (error: { statusCode?: number; message?: string }) => {
            assert.equal(error.statusCode, status)
            assert.match(error.message ?? "", pattern)
            return true
        })

    await refused({ ids: [], assignedTo: to }, /Select at least one lead/)
    await refused({ ids: Array(201).fill(String(lead.arjun)), assignedTo: to }, /at most 200/)
    await refused({ ids: ["not-an-id"], assignedTo: to }, /Invalid lead id/)
    await refused({ ids: [String(lead.arjun)], assignedTo: "not-an-id" }, /Invalid person/)
    // The only lead is in the US, which the manager cannot see.
    await refused({ ids: [String(lead.us)], assignedTo: to }, /None of the selected leads/, 404)
})

test("a US Leads Manager gives a US lead to a US Sales Agent, who is told even without a rule", async () => {
    const result = await runWithRegionContext({ regions: ["US"], writeRegion: "US" }, () =>
        assignLeads(US_MANAGER, { ids: [String(lead.us)], assignedTo: String(id.usAgent) })
    )
    assert.equal(result.updated, 1)

    // Role 65 is not in the rule for 1040. The new person is always added.
    const rows = await Notification.find({ type: EVENT_CODE.LEADS_ASSIGNED }).lean<Array<Record<string, unknown>>>()
    assert.deepEqual(rows.map((r) => String(r.recipient)), [String(id.usAgent)])
})

test("the person filter lists who can take leads, and who holds some, even a person who left", async () => {
    await withoutRegionScope(() =>
        Lead.collection.updateOne({ _id: lead.neha }, { $set: { assignedTo: id.gone } })
    )

    const pickable = await inIndia(() => listLeadAssignees(["IN"], false))
    assert.deepEqual(pickable.map((p) => p.name), ["Asha Rao", "Vikram Shah"])
    assert.ok(pickable.every((p) => p.canTake && p.active))

    const all = await inIndia(() => listLeadAssignees([], true))
    assert.deepEqual(all.map((p) => [p.name, p.canTake, p.active]), [
        ["Asha Rao", true, true],
        ["Gone Person", false, false],
        ["Vikram Shah", true, true],
    ])
})

test("the lead page and the list show names, even of a person who left", async () => {
    const at = new Date("2026-12-01T05:30:00.000Z")
    const shown = await describeAssignment({ assignedTo: id.gone, assignedBy: id.manager, assignedAt: at })
    assert.deepEqual(shown, {
        to: { _id: String(id.gone), name: "Gone Person", role: 60, active: false },
        by: { _id: String(id.manager), name: "Robin Sharma", role: 15, active: true },
        at: at.toISOString(),
    })
    assert.equal(await describeAssignment({ assignedTo: null }), null)

    const rows = await withAssignees([{ assignedTo: id.asha }, { assignedTo: null }, { assignedTo: new Types.ObjectId() }])
    assert.equal(rows[0].assignee?.name, "Asha Rao")
    assert.equal(rows[1].assignee, null)
    assert.equal(rows[2].assignee?.name, "Unknown person")
})

test("the notification text for two leads, and for leads taken from several people", () => {
    const actor = { id: "x", name: "Robin Sharma" }
    const two = renderMessage(
        EVENT_CODE.LEADS_ASSIGNED,
        { count: 2, assignee: { _id: "a", name: "Asha Rao" }, leads: [{ _id: "1", name: "Arjun Mehta" }, { _id: "2", name: "Neha Gupta" }], from: [] },
        actor
    )
    assert.equal(two.title, "Robin assigned 2 leads to Asha Rao")
    assert.equal(two.body, "Arjun Mehta and Neha Gupta")

    const mixed = renderMessage(
        EVENT_CODE.LEADS_ASSIGNED,
        {
            count: 12,
            assignee: { _id: "a", name: "Asha Rao" },
            leads: [{ _id: "1", name: "Arjun Mehta" }, { _id: "2", name: "Neha Gupta" }],
            from: [{ name: "Vikram Shah", count: 4 }, { name: "Neha Iyer", count: 2 }],
        },
        actor
    )
    assert.equal(mixed.body, "Arjun Mehta, Neha Gupta and 10 more · 6 reassigned from 2 people")
})
