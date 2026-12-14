

export default function Tag({ children, className = "border-[#1A1A1A] text-[#1A1A1A]"}:
	{ children: React.ReactNode; className?: string; }) 
{
    return (
        <span className={`px-3 py-0.5 rounded-[10px] border-2 text-xs font-medium ${className}`}>
            {children}
        </span>
    );
}