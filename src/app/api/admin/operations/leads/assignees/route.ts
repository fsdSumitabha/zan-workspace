import { NextRequest, NextResponse } from "next/server"
import dbConnect from "@/lib/db/dbConnect"
import { requireRole } from "@/lib/auth/requireRole"
import { LEAD_ASSIGNER_ROLES } from "@/constants/leadAssignRoles"
import { REGION_CODES, type RegionCode } from "@/lib/region"
import { errorResponse, LeadSourceError } from "@/lib/lead-sources/http"
import { listLeadAssignees } from "@/lib/leads/assign"

/**
 * GET /api/admin/operations/leads/assignees?regions=IN,US
 *
 * People leads can be given to: active, with a role in LEAD_ASSIGNEE_ROLES,
 * holding every region asked for. The assign dialog uses this. With no
 * `regions`, everyone like that in any region the caller is viewing.
 *
 * GET /api/admin/operations/leads/assignees?holders=1
 *
 * The same, plus everyone who holds a lead now, whatever their role, even
 * a person who left. Those come with `canTake: false`. The person filter of
 * the Assign leads page uses this, so their leads can be found and moved.
 *
 * The User queries are region-scoped for the caller, like everywhere else.
 */
export async function GET(req: NextRequest) {
    try {
        await requireRole(req, LEAD_ASSIGNER_ROLES)
        await dbConnect()

        const { searchParams } = new URL(req.url)
        const asked = [
            ...new Set(
                (searchParams.get("regions") ?? "")
                    .split(",")
                    .map((r) => r.trim().toUpperCase())
                    .filter(Boolean)
            ),
        ]

        const unknown = asked.filter((r) => !(REGION_CODES as readonly string[]).includes(r))
        if (unknown.length > 0) throw new LeadSourceError(`Unknown region: ${unknown.join(", ")}`, 400)

        const holders = ["1", "true"].includes(searchParams.get("holders") ?? "")
        const people = await listLeadAssignees(asked as RegionCode[], holders)

        return NextResponse.json({ success: true, data: people })
    } catch (error) {
        return errorResponse(error, "Failed to load people")
    }
}
