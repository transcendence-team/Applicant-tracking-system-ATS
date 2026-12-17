

export default function Tag({ children, className = "border-primary/15 bg-primary-light text-primary"}:
	{ children: React.ReactNode; className?: string; }) 
{
    return (
        <span className={`px-3 py-0.5 rounded-[10px] border-2 text-xs font-medium ${className}`}>
            {children}
        </span>
    );
}
