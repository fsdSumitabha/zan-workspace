/**
 * Who can do what in email marketing. Existing roles only. See USER_ROLE_META.
 *
 * Edit the lists here. The API routes, the page guard in src/proxy.ts, the
 * sidebar and the buttons all read them, so nothing else needs to change.
 *
 * Region still applies on top of every list. A US Leads Manager sees US
 * campaigns only, like everything else in the app.
 *
 * Same shape as src/constants/leadSourceRoles.ts.
 */
export const EMAIL_ROLES = {
    /**
     * The settings screen: sender identities and the global kill switch.
     *
     * 10 Admin, 15 Operations Manager. Nobody else.
     *
     * Deliberately not 45 or 50, who can do everything else here. These
     * two controls decide who the company appears to be when it sends
     * mail, and can stop every campaign at once.
     *
     * The cost of keeping it this small: a sender identity has to exist
     * before anybody can send a campaign, so an Admin creates it once
     * during setup. Day to day nobody needs this screen.
     */
    ADMIN: [10, 15],

    /**
     * Everything SEND and AUTHOR can do, plus delete campaigns, templates,
     * audiences, contacts and images, and add an address to the
     * do-not-email list.
     *
     * 50 Digital Marketer is who this module is for.
     */
    MANAGE: [10, 15, 45, 50],

    /**
     * Schedule, send now, pause, resume, cancel and archive a campaign.
     * Everything the campaign action route does.
     *
     * 60 Business Development Executive sends too: the owner decided on
     * 2026-11-30 that a BDE may send the campaigns they write. A BDE is
     * still not in MANAGE, so cannot delete campaigns, templates,
     * audiences or contacts, or add to the do-not-email list.
     */
    SEND: [10, 15, 45, 50, 60],

    /**
     * Create and edit drafts, templates, audiences and contacts, and
     * upload images.
     *
     * 60 Business Development Executive.
     */
    AUTHOR: [10, 15, 45, 50, 60],

    /**
     * Read campaigns, reports and delivery activity. Change nothing.
     *
     * The same roles that can open the Leads list, minus the ones with no
     * reason to read marketing results.
     */
    VIEW: [10, 15, 45, 50, 60, 65, 69, 70],
} as const

/** Everyone who can open the email marketing pages at all. */
export const EMAIL_ACCESS_ROLES: number[] = [...EMAIL_ROLES.VIEW]

export const EMAIL_ADMIN_ROLES: number[] = [...EMAIL_ROLES.ADMIN]

export const EMAIL_MANAGE_ROLES: number[] = [...EMAIL_ROLES.MANAGE]

export const EMAIL_SEND_ROLES: number[] = [...EMAIL_ROLES.SEND]

export const EMAIL_AUTHOR_ROLES: number[] = [...EMAIL_ROLES.AUTHOR]

export function canUseEmail(role: number | null | undefined): boolean {
    return role != null && EMAIL_ACCESS_ROLES.includes(role)
}

/** Sender identities and the kill switch. The settings screen. */
export function canAdministerEmail(role: number | null | undefined): boolean {
    return role != null && EMAIL_ADMIN_ROLES.includes(role)
}

/** Delete things, and add to the do-not-email list. */
export function canManageEmail(role: number | null | undefined): boolean {
    return role != null && EMAIL_MANAGE_ROLES.includes(role)
}

/** Schedule, send now, pause, resume, cancel, archive. */
export function canSendEmail(role: number | null | undefined): boolean {
    return role != null && EMAIL_SEND_ROLES.includes(role)
}

/** Create and edit drafts and templates. */
export function canAuthorEmail(role: number | null | undefined): boolean {
    return role != null && EMAIL_AUTHOR_ROLES.includes(role)
}
