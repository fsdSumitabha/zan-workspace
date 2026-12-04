import { NextResponse } from "next/server"
import type { NextRequest } from "next/server"
import { jwtVerify, type JWTPayload } from "jose"
import { LEAD_SOURCE_ACCESS_ROLES, LEAD_SOURCE_MANAGE_ROLES } from "@/constants/leadSourceRoles"
import { AD_TRACKING_VIEW_ROLES, LEAD_IMPORT_ROLES } from "@/constants/adTrackingRoles"
import { LEAD_ASSIGNER_ROLES } from "@/constants/leadAssignRoles"
import {
    EMAIL_ACCESS_ROLES,
    EMAIL_ADMIN_ROLES,
    EMAIL_AUTHOR_ROLES,
} from "@/constants/emailRoles"

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET!)

interface AuthPayload extends JWTPayload {
    id: string
    role: number
}

const OBJECT_ID = String.raw`[a-f0-9]{24}`

// Centralized RBAC config — add new protected paths here.
// Keep role lists in sync with each entity's backend PATCH handler and
// the UI Edit-button gates in the corresponding *Details component.
const routePermissions: Array<{ pattern: RegExp; roles: number[] }> = [
    { pattern: /^\/admin\/operations\/users(\/|$)/, roles: [10,45, 20, 69] },
    { pattern: /^\/admin\/operations\/users\/create(\/|$)/, roles: [10, 20, 69] },
    { pattern: /^\/admin\/operations\/users\/[^\/]+\/edit(\/|$)/, roles: [10, 20] },
    { pattern: /^\/admin\/operations\/leads\/create(\/|$)/, roles: [10, 15, 45, 50, 60, 69, 70] },
    // Assign leads. Role list in src/constants/leadAssignRoles.ts.
    { pattern: /^\/admin\/operations\/leads\/assign(\/|$)/, roles: LEAD_ASSIGNER_ROLES },
    { pattern: new RegExp(`^/admin/operations/leads/${OBJECT_ID}/convert(/|$)`), roles: [10,45, 60, 69, 70], },
    { pattern: new RegExp(`^/admin/operations/clients/${OBJECT_ID}/projects/create(/|$)`), roles: [10,45, 60, 70], },
    { pattern: new RegExp(`^/admin/operations/leads/${OBJECT_ID}/edit(/|$)`), roles: [10,45, 60, 69, 70] },
    { pattern: new RegExp(`^/admin/operations/clients/${OBJECT_ID}/edit(/|$)`), roles: [10,45, 60, 69, 70] },
    { pattern: new RegExp(`^/admin/operations/projects/${OBJECT_ID}/edit(/|$)`), roles: [10,45, 60, 70] },
    // Lead sources. The first match wins, so the manager pages come first.
    // Role lists live in src/constants/leadSourceRoles.ts.
    { pattern: /^\/admin\/operations\/lead-sources\/(upload|uploads)(\/|$)/, roles: LEAD_SOURCE_MANAGE_ROLES },
    { pattern: /^\/admin\/operations\/lead-sources(\/|$)/, roles: LEAD_SOURCE_ACCESS_ROLES },
    // Ad tracking. The import pages first, since the first match wins.
    // Role lists live in src/constants/adTrackingRoles.ts.
    { pattern: /^\/admin\/operations\/ad-tracking\/(import|imports)(\/|$)/, roles: LEAD_IMPORT_ROLES },
    { pattern: /^\/admin\/operations\/ad-tracking(\/|$)/, roles: AD_TRACKING_VIEW_ROLES },
    // Email marketing. The first match wins, so settings comes before the
    // catch-all. Role lists live in src/constants/emailRoles.ts.
    //
    // The MJML editor is at /admin/email-studio, outside /operations, because
    // the operations layout is a fixed three-column grid with a sticky side
    // panel and a full-screen editor cannot live inside it.
    { pattern: /^\/admin\/operations\/email\/settings(\/|$)/, roles: EMAIL_ADMIN_ROLES },
    { pattern: /^\/admin\/operations\/email(\/|$)/, roles: EMAIL_ACCESS_ROLES },
    { pattern: /^\/admin\/email-studio(\/|$)/, roles: EMAIL_AUTHOR_ROLES },
]

function getRequiredRoles(pathname: string): number[] | null {
    const match = routePermissions.find((rp) => rp.pattern.test(pathname))
    return match ? match.roles : null
}

export async function proxy(req: NextRequest) {
    const token = req.cookies.get("auth_token")?.value
    const { pathname } = req.nextUrl

    // Public route (login)
    if (pathname.startsWith("/admin/authentication/login")) {
        if (token) {
            try {
                await jwtVerify(token, JWT_SECRET)

                // Already logged in → redirect to dashboard
                return NextResponse.redirect(
                    new URL("/admin/operations", req.url)
                )
            } catch {
                // invalid token → allow access to login
            }
        }

        return NextResponse.next()
    }

    // Protected routes (everything under /admin except login)
    if (pathname.startsWith("/admin")) {
        if (!token) {
            return NextResponse.redirect(
                new URL("/admin/authentication/login", req.url)
            )
        }

        try {
            const { payload } = await jwtVerify(token, JWT_SECRET)
            const user = payload as AuthPayload

            // RBAC check
            const requiredRoles = getRequiredRoles(pathname)
            if (requiredRoles && !requiredRoles.includes(user.role)) {
                // Authenticated but not authorized
                return NextResponse.redirect(
                    new URL("/admin/authentication/unauthorized", req.url)
                )
            }

            return NextResponse.next()
        } catch {
            return NextResponse.redirect(
                new URL("/admin/authentication/unauthorized", req.url)
            )
        }
    }

    return NextResponse.next()
}