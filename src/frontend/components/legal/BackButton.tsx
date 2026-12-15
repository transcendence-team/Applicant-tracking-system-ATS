"use client";

import { useRouter } from "next/navigation";

export default function BackButton() {
  const router = useRouter();

  function handleBack() {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push("/login");
    }
  }

  return (
    <button onClick={handleBack} className="text-sm text-gray-500 hover:underline">
      ← Back
    </button>
  );
}