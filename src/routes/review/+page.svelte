<script lang="ts">
	import { goto } from '$app/navigation';
	import DashboardPage from '$lib/components/common/DashboardPage.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import { PAGE_DESCRIPTIONS } from '$lib/page-descriptions';
	import { Button } from '$lib/components/ui/button';
	import * as Tabs from '$lib/components/ui/tabs';
	import LoanRequestStatusBadge from '$lib/components/loan-requests/LoanRequestStatusBadge.svelte';
	import PaymentSubmissionStatusBadge from '$lib/components/payment-submissions/PaymentSubmissionStatusBadge.svelte';
	import ConfirmPaymentDialog from '$lib/components/payment-submissions/ConfirmPaymentDialog.svelte';
	import ListEmptyState from '$lib/components/common/ListEmptyState.svelte';
	import { formatCurrency, formatDate } from '$lib/format';
	import { cn } from '$lib/utils';
	import { ClipboardCheck } from 'lucide-svelte';

	let { data } = $props();

	const statusChips = [
		{ value: 'pending', label: 'Pending' },
		{ value: 'approved', label: 'Approved' },
		{ value: 'rejected', label: 'Rejected' },
		{ value: 'withdrawn', label: 'Withdrawn' },
		{ value: 'all', label: 'All' }
	];

	let confirmPaymentId = $state<number | null>(null);

	const activeTab = $derived(
		data.showLoanRequests && data.showPayments
			? data.tab
			: data.showPayments
				? 'payments'
				: 'requests'
	);

	function setTab(tab: string) {
		const params = new URLSearchParams();
		params.set('tab', tab);
		params.set('status', data.statusFilter);
		goto(`/review?${params.toString()}`);
	}

	function setStatus(status: string) {
		const params = new URLSearchParams();
		params.set('tab', data.tab);
		params.set('status', status);
		goto(`/review?${params.toString()}`);
	}

	async function handleReviewRefresh() {
		await goto(`/review?tab=${activeTab}&status=${data.statusFilter}`, {
			invalidateAll: true
		});
	}
</script>

<svelte:head><title>To review</title></svelte:head>

<DashboardPage>
	<PageHeader title="To review" description={PAGE_DESCRIPTIONS.review} />

	{#if data.showLoanRequests && data.showPayments}
		<Tabs.Root value={data.tab} onValueChange={setTab} class="mt-4">
			<Tabs.List class="grid w-full max-w-md grid-cols-2">
				<Tabs.Trigger value="requests" class="touch-target min-h-11">
					Loan requests
				</Tabs.Trigger>
				<Tabs.Trigger value="payments" class="touch-target min-h-11">Payments</Tabs.Trigger>
			</Tabs.List>
		</Tabs.Root>
	{/if}

	<div class="mt-4 flex flex-wrap gap-2">
		{#each statusChips as chip (chip.value)}
			<Button
				variant={data.statusFilter === chip.value ? 'default' : 'outline'}
				size="sm"
				class="touch-target min-h-10"
				onclick={() => setStatus(chip.value)}
			>
				{chip.label}
			</Button>
		{/each}
	</div>

	<div class="mt-6 space-y-2">
		{#if (activeTab === 'requests' && data.showLoanRequests) || (!data.showPayments && data.showLoanRequests)}
			{#if data.loanRequests.length === 0}
				<ListEmptyState
					icon={ClipboardCheck}
					message="No loan requests in this filter."
				/>
			{:else}
				<ul class="list-group divide-y divide-border">
					{#each data.loanRequests as row (row.id)}
						<li>
							<a
								href="/loans/requests/{row.id}"
								class={cn(
									'native-press list-row flex min-h-14 flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between'
								)}
							>
								<div class="min-w-0">
									<p class="truncate text-sm font-semibold">{row.loanName}</p>
									<p class="text-xs text-muted-foreground">
										{formatCurrency(Number(row.requestedAmount))} · Due {formatDate(row.dueDate)}
									</p>
								</div>
								<LoanRequestStatusBadge status={row.status} />
							</a>
						</li>
					{/each}
				</ul>
			{/if}
		{:else if data.showPayments}
			{#if data.paymentSubmissions.length === 0}
				<ListEmptyState
					icon={ClipboardCheck}
					message="No payments in this filter."
				/>
			{:else}
				<ul class="list-group divide-y divide-border">
					{#each data.paymentSubmissions as row (row.id)}
						<li>
							<button
								type="button"
								class="native-press list-row flex min-h-14 w-full flex-col gap-1 py-3 text-left sm:flex-row sm:items-center sm:justify-between"
								onclick={() => {
									if (row.status === 'pending') confirmPaymentId = row.id;
									else goto(`/loans/${row.loanId}`);
								}}
							>
								<div class="min-w-0">
									<p class="truncate text-sm font-semibold">{row.loanName}</p>
									<p class="text-xs text-muted-foreground">
										{formatCurrency(Number(row.amount))} · Paid {formatDate(row.paidDate)}
									</p>
								</div>
								<PaymentSubmissionStatusBadge status={row.status} />
							</button>
						</li>
					{/each}
				</ul>
			{/if}
		{/if}
	</div>
</DashboardPage>

<ConfirmPaymentDialog
	submissionId={confirmPaymentId}
	open={confirmPaymentId != null}
	onOpenChange={(open) => {
		if (!open) confirmPaymentId = null;
	}}
	onResolved={handleReviewRefresh}
/>