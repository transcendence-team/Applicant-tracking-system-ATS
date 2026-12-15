"use client";

import { useRouter } from "next/navigation";

export default function BackButton() {
  const router = useRouter();

  function handleBack() {
    const canGoBack =
      window.history.length > 1 &&
      (!document.referrer || document.referrer.startsWith(window.location.origin));
    if (canGoBack) {
      router.back();
    } else {
      router.push("/login");
    }
  }

  return (
    <button type="button" onClick={handleBack} className="text-sm text-gray-500 hover:underline cursor-pointer">
      ← Back
    </button>
  );
}