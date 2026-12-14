import { Suspense } from "react";
import JobsPage from "../(hr)/jobs/page";

export default function AdminDashboard() {
    return (
        <Suspense>
            <JobsPage/>
        </Suspense>
    );
}