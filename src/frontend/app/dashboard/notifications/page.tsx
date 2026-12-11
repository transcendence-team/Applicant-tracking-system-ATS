import type { Metadata } from "next";
import PageHeader from "@/components/dashboard/PageHeader";

export const metadata: Metadata = {
	title: "Notifications",
};

export default function Notifications() {
    return (
        <PageHeader title="Notifications"/>
    );
}