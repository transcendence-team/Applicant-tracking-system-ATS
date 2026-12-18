import Button from "./Button";
import FeedbackMessage from "./FeedbackMessage";
import Modal from "./Modal";

type ConfirmDialogProps = {
	title: string;
	description: React.ReactNode;
	confirmLabel: string;
	busyLabel: string;
	busy: boolean;
	error?: string;
	onConfirm: () => void;
	onClose: () => void;
	children?: React.ReactNode;
};

export default function ConfirmDialog({
	title, description, confirmLabel, busyLabel, busy, error, onConfirm, onClose, children,
}: ConfirmDialogProps) {
	return (
		<Modal title={title} variant="confirm" onClose={onClose} locked={busy}>
			<p className="mt-2 break-words text-sm text-primary-dark/70">{description}</p>
			<form
				className="mt-4 space-y-4"
				onSubmit={(event) => {
					event.preventDefault();
					if (!busy) onConfirm();
				}}
			>
				{children}
				<FeedbackMessage>{error}</FeedbackMessage>
				<div className="flex flex-wrap justify-end gap-3">
					<Button type="button" size="sm" variant="secondary" disabled={busy} onClick={onClose}>
						Cancel
					</Button>
					<Button type="submit" size="sm" variant="danger" disabled={busy}>
						{busy ? busyLabel : confirmLabel}
					</Button>
				</div>
			</form>
		</Modal>
	);
}
