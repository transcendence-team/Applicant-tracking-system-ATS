"use client";

import { useRef } from "react";
import Button from "./Button";

type FileUploadButtonProps = {
	accept: string;
	onFile: (file: File) => void;
	disabled?: boolean;
	uploading?: boolean;
	children: React.ReactNode;
	variant?: "primary" | "secondary";
};

export default function FileUploadButton({
	accept, onFile, disabled, uploading, children, variant = "primary",
}: FileUploadButtonProps) {
	const input = useRef<HTMLInputElement>(null);

	return (
		<>
			<Button
				type="button"
				onClick={() => input.current?.click()}
				disabled={disabled || uploading}
				variant={variant}
				size="xs"
			>
				{uploading ? "Uploading..." : children}
			</Button>
			<input
				ref={input}
				type="file"
				accept={accept}
				disabled={disabled || uploading}
				className="hidden"
				onChange={(event) => {
					const file = event.currentTarget.files?.[0];
					event.currentTarget.value = "";
					if (file) onFile(file);
				}}
			/>
		</>
	);
}
