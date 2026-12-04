import { EventType } from "./eventTypes"
import { UserRole } from "./userRoles"

export const NOTIFICATION_RULES: Partial<Record<EventType, UserRole[]>> = {
    1000: [ 10, 30, 45, 60 ],   // Lead created
    1010: [ 10, 30, 45, 60 ],   // Lead converted
    1020: [ 10, 30, 45, 60 ],   //Lead Status changed
    1030: [ 10, 30, 45, 60 ],   // Leads imported from a sheet. Same people as Lead created.
    // Leads assigned. Same people as Lead created, so every BDE sees it.
    // src/lib/leads/assign.ts also adds the new person and the people the
    // leads were taken from, whatever their role.
    1040: [ 10, 30, 45, 60 ],

    1100: [ 10, 30, 45, 60 ],   // Client created
    1110: [ 10, 30, 45, 60 ],   // Client Status changed

    1200: [ 10, 30, 45, 60 ],   // Project created
    1210: [ 10, 30, 45, 60 ],   // Project Status changed

    2010: [ 10, 30, 45, 60 ],   // Meeting Scheduled
    2020: [ 10, 30, 45, 60 ],   // Meeting Rescheduled
    2030: [ 10, 30, 45, 60 ],   // Meeting Cancelled
    2040: [ 10, 30, 45, 60 ],   // Meeting Missed
    2050: [ 10, 30, 45, 60 ],   // Meeting Completed

    2110: [ 10, 30, 45, 60 ],   // Note Added
    
    2210: [ 10, 45, 60 ],   // Call Made
    
    2310: [ 10, 30, 45, 60 ],   // Document Uploaded
    
    2410: [ 10, 30, 45, 60, 70 ],  // Quotation Sent - also notify accountants

    // 2510 (Status Changed) has no rule on purpose. It is the timeline entry
    // that a stage change writes. The stage change itself notifies as 1020,
    // 1110 or 1210, so a rule here would send every stage change twice.
} as const