import Link from "next/link";

export default function LegalLinks({ className = "text-primary"}: {className?: string;}) {
  return (
    <div className={`flex gap-6 text-xs ${className}`}>
      <Link href="/terms" className="hover:underline">
        Terms
      </Link>
      <Link href="/privacy" className="hover:underline">
        Privacy
      </Link>
    </div>
  );
}
