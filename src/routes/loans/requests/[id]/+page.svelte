<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import DashboardPage from '$lib/components/common/DashboardPage.svelte';
	import PageBackHeader from '$lib/components/common/PageBackHeader.svelte';
	import LoanRequestStatusBadge from '$lib/components/loan-requests/LoanRequestStatusBadge.svelte';
	import LoanRequestForm from '$lib/components/loan-requests/LoanRequestForm.svelte';
	import ApproveLoanRequestDialog from '$lib/components/loan-requests/ApproveLoanRequestDialog.svelte';
	import RejectLoanRequestDialog from '$lib/components/loan-requests/RejectLoanRequestDialog.svelte';
	import { Button } from '$lib/components/ui/button';
	import { formatCurrency, formatDate } from '$lib/format';
	import { canTransition } from '$lib/loan-requests/state';
	import { toast } from '$lib/toast';

	let { data } = $props();

	let showApprove = $state(false);
	let showReject = $state(false);
	let isEditing = $state(false);

	const request = $derived(data.request);
	const canEdit = $derived(
		data.isRequester && canTransition(request.status, 'edit')
	);
	const canWithdraw = $derived(
		data.isRequester && canTransition(request.status, 'withdraw')
	);
	const canDecide = $derived(
		data.canDecide &&
			(canTransition(request.status, 'approve') ||
				canTransition(request.status, 'reject') ||
				canTransition(request.status, 'accept'))
	);

	async function withdraw() {
		const response = await fetch(`/api/loan-requests/${request.id}/withdraw`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ version: request.version })
		});
		const payload = await response.json();
		if (!response.ok) {
			toast.error(payload.error ?? 'Withdraw failed.');
			return;
		}
		toast.success('Request withdrawn.');
		await invalidateAll();
	}

	async function refresh() {
		await invalidateAll();
	}
</script>

<svelte:head><title>{request.loanName}</title></svelte:head>

<DashboardPage class="max-w-2xl">
	<PageBackHeader
		title={request.loanName}
		backLabel="Back"
		onBack={() => goto('/review?tab=requests')}
	/>

	<div class="mt-4 flex flex-wrap items-center gap-2">
		<LoanRequestStatusBadge status={request.status} />
		{#if request.approvedLoanId}
			<Button href="/loans/{request.approvedLoanId}" variant="outline" size="sm" class="min-h-10">
				Open loan
			</Button>
		{/if}
	</div>

	<dl class="mt-6 space-y-3 text-sm">
		<div class="flex justify-between gap-4">
			<dt class="text-muted-foreground">Amount</dt>
			<dd class="font-medium">{formatCurrency(Number(request.requestedAmount))}</dd>
		</div>
		<div class="flex justify-between gap-4">
			<dt class="text-muted-foreground">Due</dt>
			<dd class="font-medium">{formatDate(request.dueDate)}</dd>
		</div>
		<div class="flex justify-between gap-4">
			<dt class="text-muted-foreground">Type</dt>
			<dd class="font-medium">{request.type}</dd>
		</div>
		{#if request.decisionReason}
			<div class="rounded-lg bg-muted px-3 py-2 text-muted-foreground">
				{request.decisionReason}
			</div>
		{/if}
	</dl>

	{#if isEditing && canEdit}
		<div class="mt-8">
			<LoanRequestForm
				existing={{
					...request,
					payload: (request.payload ?? {}) as { borrowerMessage?: string | null }
				}}
				onSuccess={async () => {
					isEditing = false;
					await refresh();
				}}
				onCancel={() => (isEditing = false)}
			/>
		</div>
	{:else}
		<div class="mt-8 flex flex-col gap-2 sm:flex-row sm:flex-wrap">
			{#if canEdit}
				<Button type="button" class="min-h-11" onclick={() => (isEditing = true)}>Edit</Button>
			{/if}
			{#if canWithdraw}
				<Button type="button" variant="outline" class="min-h-11" onclick={withdraw}>
					Withdraw
				</Button>
			{/if}
			{#if canDecide}
				<Button type="button" class="min-h-11" onclick={() => (showApprove = true)}>
					Approve
				</Button>
				<Button type="button" variant="destructive" class="min-h-11" onclick={() => (showReject = true)}>
					Reject
				</Button>
			{/if}
		</div>
	{/if}
</DashboardPage>

<ApproveLoanRequestDialog
	open={showApprove}
	onOpenChange={(open) => (showApprove = open)}
	requestId={request.id}
	version={request.version}
	defaultAmount={Number(request.requestedAmount)}
	proposedInterestRate={Number(request.proposedInterestRate)}
	proposedInterestType={request.proposedInterestType}
	proposedInterestPeriods={request.payload?.proposedInterestPeriods ?? []}
	onApproved={async (loanId) => {
		await goto(`/loans/${loanId}`);
	}}
	onAccepted={refresh}
/>

<RejectLoanRequestDialog
	open={showReject}
	onOpenChange={(open) => (showReject = open)}
	requestId={request.id}
	version={request.version}
	onRejected={refresh}
/>