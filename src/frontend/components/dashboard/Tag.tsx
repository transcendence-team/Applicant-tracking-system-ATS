

export default function Tag({ children }: { children: React.ReactNode }) {
	return (
		<span className="px-3 py-0.5 rounded-[10px] border-2 border-[#1A1A1A] text-xs font-medium text-[#1A1A1A]">
			{children}
		</span>
	);
}