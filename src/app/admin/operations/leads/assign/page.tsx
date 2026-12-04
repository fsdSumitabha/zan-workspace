import { Suspense } from "react"
import AssignLeadsClient, { AssignRowsSkeleton } from "./AssignLeadsClient"

export default function Page() {
    return (
        <Suspense fallback={<AssignRowsSkeleton />}>
            <AssignLeadsClient />
        </Suspense>
    )
}
