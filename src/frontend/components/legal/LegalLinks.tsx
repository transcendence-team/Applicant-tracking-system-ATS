import Link from "next/link";

export default function LegalLinks({ className = "text-[#EDEDED]"}: {className?: string;}) {
  return (
    <div className={`flex gap-4 text-xs ${className}`}>
      <Link href="/privacy" className="hover:underline">
        Privacy
      </Link>
      <Link href="/terms" className="hover:underline">
        Terms
      </Link>
    </div>
  );
}