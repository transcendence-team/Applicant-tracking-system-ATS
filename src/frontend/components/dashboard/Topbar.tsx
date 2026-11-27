


export default function TopBar() {
	const email = "ayoub@gmail.com"; // hardcoded
	return (
		<header className="h-[60px] pl-6 pr-10 flex items-center justify-between absolute inset-x-0 top-10 z-10 pointer-events-none">
			<p className="text-2xl text-white pointer-events-auto">LOGO</p>

			<div className="h-[60px] px-4 rounded-[14px] bg-[#EDEDED] flex items-center gap-3 pointer-events-auto">
				<span className="hidden md:block text-sm text-black">{email}</span>
				<div className="w-10 h-10 rounded-full bg-[#1A1A1A] text-white flex items-center justify-center font-semibold"></div>
			</div>
		</header>
	);
}