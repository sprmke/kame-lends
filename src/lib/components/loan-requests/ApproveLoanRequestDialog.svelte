<script lang="ts">
	import ResponsiveModal from '$lib/components/common/ResponsiveModal.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import SearchableSelect from '$lib/components/common/SearchableSelect.svelte';
	import ReceiptUploadField from '$lib/components/common/ReceiptUploadField.svelte';
	import { toLocalDateString } from '$lib/date-utils';
	import { toast } from '$lib/toast';
	import type { PaymentReceipt } from '$lib/payment-receipts';
	import type { Investor } from '$lib/types';

	interface Props {
		open: boolean;
		onOpenChange: (open: boolean) => void;
		requestId: number;
		version: number;
		defaultAmount: number;
		proposedInterestRate?: number;
		proposedInterestType?: 'rate' | 'fixed';
		proposedInterestPeriods?: Array<{
			dueDate: string | Date;
			interestRate: number;
			interestType?: 'rate' | 'fixed';
		}>;
		onApproved?: (loanId: number) => void | Promise<void>;
		onAccepted?: () => void | Promise<void>;
	}

	let {
		open,
		onOpenChange,
		requestId,
		version,
		defaultAmount,
		proposedInterestRate = 0,
		proposedInterestType = 'rate',
		proposedInterestPeriods = [],
		onApproved,
		onAccepted
	}: Props = $props();

	let investors = $state<Investor[]>([]);
	let investorId = $state('');
	let amount = $state('');
	let sentDate = $state(toLocalDateString(new Date()));
	let receipts = $state<PaymentReceipt[]>([]);
	let isApproving = $state(false);
	let isAccepting = $state(false);

	$effect(() => {
		if (!open) return;
		amount = String(defaultAmount);
		let active = true;
		fetch('/api/investors?simple=true')
			.then((r) => r.json())
			.then((data) => {
				if (active && Array.isArray(data)) {
					investors = data;
					if (data[0]) investorId = String(data[0].id);
				}
			})
			.catch(() => toast.error('Could not load investors.'));
		return () => {
			active = false;
		};
	});

	const investorOptions = $derived(
		investors.map((row) => ({ value: String(row.id), label: row.name }))
	);

	function buildInvestorPayload() {
		const periods = proposedInterestPeriods.map((period) => ({
			dueDate: period.dueDate,
			interestRate: Number(period.interestRate),
			interestType: period.interestType ?? proposedInterestType
		}));
		return [
			{
				investorId: Number(investorId),
				amount: Number(amount),
				interestRate: Number(proposedInterestRate),
				interestType: proposedInterestType,
				hasMultipleInterest: periods.length > 0,
				interestPeriods: periods,
				sentDate,
				receipts
			}
		];
	}

	async function acceptOnly() {
		isAccepting = true;
		try {
			const response = await fetch(`/api/loan-requests/${requestId}/accept`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ version })
			});
			const payload = await response.json();
			if (!response.ok) {
				toast.error(payload.error ?? 'Accept failed.');
				return;
			}
			toast.success('Marked accepted.');
			onOpenChange(false);
			await onAccepted?.();
		} catch {
			toast.error('Accept failed.');
		} finally {
			isAccepting = false;
		}
	}

	async function approveWithLoan() {
		if (!investorId) {
			toast.error('Pick an investor.');
			return;
		}
		isApproving = true;
		try {
			const idempotencyKey = crypto.randomUUID();
			const response = await fetch(`/api/loan-requests/${requestId}/approve`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'Idempotency-Key': idempotencyKey
				},
				body: JSON.stringify({
					version,
					investorData: buildInvestorPayload()
				})
			});
			const payload = await response.json();
			if (!response.ok) {
				toast.error(payload.error ?? 'Approve failed.');
				return;
			}
			toast.success('Loan created.');
			onOpenChange(false);
			if (payload.loanId) await onApproved?.(payload.loanId);
		} catch {
			toast.error('Approve failed.');
		} finally {
			isApproving = false;
		}
	}
</script>

<ResponsiveModal {open} {onOpenChange} title="Approve request" contentClass="sm:max-w-lg">
	<div class="space-y-4">
		<div class="space-y-2">
			<Label for="approve-investor">Investor</Label>
			<SearchableSelect
				id="approve-investor"
				options={investorOptions}
				value={investorId}
				onValueChange={(v) => (investorId = v)}
				placeholder="Select investor..."
			/>
		</div>
		<div class="grid gap-4 sm:grid-cols-2">
			<div class="space-y-2">
				<Label for="approve-amount">Amount</Label>
				<Input
					id="approve-amount"
					type="number"
					inputmode="decimal"
					bind:value={amount}
					class="min-h-11"
				/>
			</div>
			<div class="space-y-2">
				<Label for="approve-sent">Sent date</Label>
				<Input id="approve-sent" type="date" bind:value={sentDate} class="min-h-11" />
			</div>
		</div>
		<ReceiptUploadField {receipts} onChange={(r) => (receipts = r)} required={true} />
	</div>
	{#snippet footer()}
		<div class="flex w-full flex-col gap-2 pb-safe">
			<Button
				type="button"
				class="min-h-11 w-full"
				disabled={isApproving || isAccepting}
				onclick={approveWithLoan}
			>
				{isApproving ? 'Approving...' : 'Approve'}
			</Button>
			<Button
				type="button"
				variant="secondary"
				class="min-h-11 w-full"
				disabled={isApproving || isAccepting}
				onclick={acceptOnly}
			>
				{isAccepting ? 'Saving...' : 'Accept'}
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