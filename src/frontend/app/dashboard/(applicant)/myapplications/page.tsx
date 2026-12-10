import { Suspense } from "react";
import MyapplicationsPage from "./MyApplications";

export default function MyApplications()
{
	return (
		<Suspense>
			<MyapplicationsPage/>
		</Suspense>
	);
}