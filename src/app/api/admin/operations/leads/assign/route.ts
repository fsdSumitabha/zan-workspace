import { NextRequest, NextResponse } from "next/server"
import dbConnect from "@/lib/db/dbConnect"
import { requireRole } from "@/lib/auth/requireRole"
import { LEAD_ASSIGNER_ROLES } from "@/constants/leadAssignRoles"
import { errorResponse, readJson } from "@/lib/lead-sources/http"
import { assignLeads } from "@/lib/leads/assign"

/**
 * POST /api/admin/operations/leads/assign
 *
 * Body: { ids: string[], assignedTo: userId }
 *
 * Gives up to 200 leads to one person, or moves them from whoever had them.
 * The Assign leads page sends many ids. The lead page sends one.
 *
 * Answer: { updated, unchanged, skipped, assignee: { _id, name } }
 *
 * One notification goes out for the whole request. See
 * src/lib/leads/assign.ts for the rules.
 */
export async function POST(req: NextRequest) {
    try {
        const user = await requireRole(req, LEAD_ASSIGNER_ROLES)
        await dbConnect()

        const result = await assignLeads(user, await readJson(req))

        return NextResponse.json({ success: true, data: result })
    } catch (error) {
        return errorResponse(error, "Failed to assign the leads")
    }
}
