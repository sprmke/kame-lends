<script lang="ts">
	import ResponsiveModal from '$lib/components/common/ResponsiveModal.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Input } from '$lib/components/ui/input';
	import { Label } from '$lib/components/ui/label';
	import { formatCurrency } from '$lib/format';
	import { toast } from '$lib/toast';

	type SplitRow = {
		loanInvestorId: number;
		investorName: string;
		amount: number;
		interestPeriodId: number | null;
	};

	interface Props {
		open: boolean;
		onOpenChange: (open: boolean) => void;
		submissionId: number | null;
		onResolved?: () => void | Promise<void>;
	}

	let { open, onOpenChange, submissionId, onResolved }: Props = $props();

	let loading = $state(false);
	let version = $state(1);
	let amount = $state(0);
	let loanName = $state('');
	let split = $state<SplitRow[]>([]);
	let rejectMode = $state(false);
	let rejectReason = $state('');
	let isSubmitting = $state(false);

	$effect(() => {
		if (!open || submissionId == null) return;
		let active = true;
		loading = true;
		rejectMode = false;
		rejectReason = '';
		Promise.all([
			fetch(`/api/payment-submissions/${submissionId}`).then((r) => r.json()),
			fetch(`/api/payment-submissions/${submissionId}/split`).then((r) => r.json())
		])
			.then(([detailWrap, splitPayload]) => {
				if (!active) return;
				if (detailWrap.error) {
					toast.error(detailWrap.error);
					return;
				}
				const detail = detailWrap.submission;
				if (!detail) return;
				version = detail.version ?? 1;
				amount = Number(detail.amount);
				const loanId = detail.loanId;
				void fetch(`/api/loans/${loanId}`)
					.then((r) => r.json())
					.then((loan) => {
						if (active && loan?.loanName) loanName = loan.loanName;
					})
					.catch(() => {
						loanName = `Loan ${loanId}`;
					});
				if (!splitPayload.error && Array.isArray(splitPayload.split)) {
					split = splitPayload.split.map(
						(row: {
							loanInvestorId: number;
							investorName: string;
							amount: number;
							interestPeriodId?: number | null;
						}) => ({
							loanInvestorId: row.loanInvestorId,
							investorName: row.investorName,
							amount: row.amount,
							interestPeriodId: row.interestPeriodId ?? null
						})
					);
				}
			})
			.catch(() => toast.error('Could not load payment.'))
			.finally(() => {
				if (active) loading = false;
			});
		return () => {
			active = false;
		};
	});

	async function confirm() {
		if (submissionId == null) return;
		isSubmitting = true;
		try {
			const idempotencyKey = crypto.randomUUID();
			const response = await fetch(`/api/payment-submissions/${submissionId}/confirm`, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'Idempotency-Key': idempotencyKey
				},
				body: JSON.stringify({
					version,
					split: split.map((row) => ({
						loanInvestorId: row.loanInvestorId,
						amount: row.amount,
						interestPeriodId: row.interestPeriodId
					}))
				})
			});
			const payload = await response.json();
			if (!response.ok) {
				toast.error(payload.error ?? 'Confirm failed.');
				return;
			}
			toast.success('Payment confirmed.');
			onOpenChange(false);
			await onResolved?.();
		} catch {
			toast.error('Confirm failed.');
		} finally {
			isSubmitting = false;
		}
	}

	async function reject() {
		if (submissionId == null) return;
		const text = rejectReason.trim();
		if (!text) {
			toast.error('Add a reason.');
			return;
		}
		isSubmitting = true;
		try {
			const response = await fetch(`/api/payment-submissions/${submissionId}/reject`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ version, reason: text })
			});
			const payload = await response.json();
			if (!response.ok) {
				toast.error(payload.error ?? 'Reject failed.');
				return;
			}
			toast.success('Payment rejected.');
			onOpenChange(false);
			await onResolved?.();
		} catch {
			toast.error('Reject failed.');
		} finally {
			isSubmitting = false;
		}
	}
</script>

<ResponsiveModal
	{open}
	{onOpenChange}
	title={rejectMode ? 'Reject payment' : 'Confirm payment'}
	contentClass="sm:max-w-lg"
>
	{#if loading}
		<p class="text-sm text-muted-foreground">Loading...</p>
	{:else if rejectMode}
		<div class="space-y-2">
			<Label for="payment-reject-reason">Reason</Label>
			<Input id="payment-reject-reason" bind:value={rejectReason} class="min-h-11" />
		</div>
	{:else}
		<p class="text-sm font-medium">{loanName}</p>
		<p class="mt-1 text-sm text-muted-foreground">Amount: {formatCurrency(amount)}</p>
		{#if split.length > 0}
			<ul class="mt-4 space-y-2 text-sm">
				{#each split as row (row.loanInvestorId)}
					<li class="flex justify-between gap-2">
						<span class="truncate">{row.investorName}</span>
						<span class="font-medium">{formatCurrency(row.amount)}</span>
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
	{#snippet footer()}
		<div class="flex w-full flex-col gap-2 pb-safe">
			{#if rejectMode}
				<Button
					type="button"
					variant="destructive"
					class="min-h-11 w-full"
					disabled={isSubmitting}
					onclick={reject}
				>
					{isSubmitting ? 'Rejecting...' : 'Reject'}
				</Button>
				<Button
					type="button"
					variant="outline"
					class="min-h-11 w-full"
					onclick={() => (rejectMode = false)}
				>
					Back
				</Button>
			{:else}
				<Button
					type="button"
					class="min-h-11 w-full"
					disabled={isSubmitting || loading}
					onclick={confirm}
				>
					{isSubmitting ? 'Confirming...' : 'Confirm'}
				</Button>
				<Button
					type="button"
					variant="destructive"
					class="min-h-11 w-full"
					disabled={loading}
					onclick={() => (rejectMode = true)}
				>
					Reject
				</Button>
			{/if}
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