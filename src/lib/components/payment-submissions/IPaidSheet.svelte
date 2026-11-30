<script lang="ts">
	import ResponsiveModal from '$lib/components/common/ResponsiveModal.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import * as Select from '$lib/components/ui/select';
	import ReceiptUploadField from '$lib/components/common/ReceiptUploadField.svelte';
	import { toLocalDateString } from '$lib/date-utils';
	import { formatCurrency } from '$lib/format';
	import { toast } from '$lib/toast';
	import type { PaymentReceipt } from '$lib/payment-receipts';
	import { hasPaymentReceipt } from '$lib/payment-receipts';

	interface Props {
		open: boolean;
		onOpenChange: (open: boolean) => void;
		loanId: number;
		onSuccess?: () => void | Promise<void>;
	}

	let { open, onOpenChange, loanId, onSuccess }: Props = $props();

	let receipts = $state<PaymentReceipt[]>([]);
	let amount = $state('');
	let paidDate = $state(toLocalDateString(new Date()));
	let purpose = $state('next_due');
	let previewText = $state<string | null>(null);
	let isSubmitting = $state(false);

	const purposeOptions = [
		{ value: 'next_due', label: 'Next due' },
		{ value: 'payoff', label: 'Payoff' },
		{ value: 'other', label: 'Other' }
	];

	$effect(() => {
		if (!open) {
			receipts = [];
			amount = '';
			previewText = null;
			return;
		}
	});

	async function loadPreview() {
		const params = new URLSearchParams({
			amount: amount || '0',
			date: paidDate,
			purpose
		});
		const response = await fetch(
			`/api/loans/${loanId}/payment-submissions/preview?${params}`
		);
		if (!response.ok) return;
		const data = await response.json();
		if (data.remainingAfter != null) {
			previewText = `Remaining after: ${formatCurrency(Number(data.remainingAfter))}`;
		}
	}

	$effect(() => {
		if (!open || !amount) return;
		const timer = window.setTimeout(() => {
			void loadPreview();
		}, 300);
		return () => window.clearTimeout(timer);
	});

	async function submit() {
		if (!hasPaymentReceipt({ receipts })) {
			toast.error('Upload a receipt.');
			return;
		}
		const parsedAmount = Number(amount);
		if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
			toast.error('Enter an amount.');
			return;
		}
		isSubmitting = true;
		try {
			const idempotencyKey = crypto.randomUUID();
			const response = await fetch(`/api/loans/${loanId}/payment-submissions`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'Idempotency-Key': idempotencyKey
				},
				body: JSON.stringify({
					amount: parsedAmount,
					paidDate,
					purpose,
					receipts
				})
			});
			const payload = await response.json();
			if (!response.ok) {
				toast.error(payload.error ?? 'Submit failed.');
				return;
			}
			toast.success('Payment submitted.');
			onOpenChange(false);
			await onSuccess?.();
		} catch {
			toast.error('Submit failed.');
		} finally {
			isSubmitting = false;
		}
	}
</script>

<ResponsiveModal {open} {onOpenChange} title="I paid" contentClass="sm:max-w-lg">
	<div class="space-y-4">
		<ReceiptUploadField {receipts} onChange={(r) => (receipts = r)} required label="Receipt" />

		<div class="grid gap-4 sm:grid-cols-2">
			<div class="space-y-2">
				<Label for="ipaid-amount">Amount</Label>
				<Input
					id="ipaid-amount"
					type="number"
					inputmode="decimal"
					bind:value={amount}
					class="min-h-11"
				/>
			</div>
			<div class="space-y-2">
				<Label for="ipaid-date">Paid date</Label>
				<Input id="ipaid-date" type="date" bind:value={paidDate} class="min-h-11" />
			</div>
		</div>

		<div class="space-y-2">
			<Label for="ipaid-purpose">Purpose</Label>
			<Select.Root
				type="single"
				value={purpose}
				onValueChange={(v) => {
					if (v) purpose = v;
				}}
			>
				<Select.Trigger id="ipaid-purpose" class="min-h-11 w-full">
					{purposeOptions.find((o) => o.value === purpose)?.label ?? purpose}
				</Select.Trigger>
				<Select.Content>
					{#each purposeOptions as opt (opt.value)}
						<Select.Item value={opt.value}>{opt.label}</Select.Item>
					{/each}
				</Select.Content>
			</Select.Root>
		</div>

		{#if previewText}
			<p class="text-sm text-muted-foreground">{previewText}</p>
		{/if}
	</div>
	{#snippet footer()}
		<div class="flex w-full flex-col gap-2 pb-safe">
			<Button type="button" class="min-h-11 w-full" disabled={isSubmitting} onclick={submit}>
				{isSubmitting ? 'Submitting...' : 'Submit'}
			</Button>
			<Button
				type="button"
				variant="outline"
				class="min-h-11 w-full"
				onclick={() => onOpenChange(false)}
			>
				Cancel
			</Button>
		</div>
	{/snippet}
</ResponsiveModal>