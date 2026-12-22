

export default function AccountTemplate({children}: {children:React.ReactNode})
{
	return (
		<div className="w-full flex justify-center motion-safe:animate-fade-in">
			{children}
		</div>
	);
}