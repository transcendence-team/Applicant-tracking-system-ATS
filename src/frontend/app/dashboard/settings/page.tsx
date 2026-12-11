import type { Metadata } from "next";
import PageHeader from "@/components/dashboard/PageHeader";

export const metadata: Metadata = {
	title: "Settings",
};

export default function Settings() {
    return (
        <PageHeader title="Settings"/>
    );
}