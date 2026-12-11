

type Props = React.InputHTMLAttributes<HTMLInputElement> & {
	label: string;
	hint?: string;
};

export default function Input({ label, hint, required, id, className = "", ...props }: Props)
{

    const inputId = id ?? props.name;

	return (
		<div className="flex flex-col gap-1">
			<label htmlFor={inputId} className="text-base font-semibold">
				{label}{required && <span className="text-red-600"> *</span>}
			</label>

			<input className={`h-[60px] px-4 rounded-[14px] bg-[#EDEDED] text-lg text-[#1A1A1A] outline-none focus:ring-2 focus:ring-[#1A1A1A] disabled:text-[#959595] disabled:cursor-not-allowed ${className}`}
				id={inputId} required={required} {...props}/>

            {hint && <p className="text-xs text-[#1A1A1A]/60">{hint}</p>}
		</div>
	);
}