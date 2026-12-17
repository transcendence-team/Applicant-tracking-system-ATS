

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

			<input className={`h-[60px] px-4 rounded-[14px] bg-primary-light text-lg text-primary-dark outline-none focus:ring-2 focus:ring-primary disabled:text-primary-dark/50 disabled:cursor-not-allowed ${className}`}
				id={inputId} required={required} {...props}/>

            {hint && <p className="text-xs text-primary-dark/70">{hint}</p>}
		</div>
	);
}
