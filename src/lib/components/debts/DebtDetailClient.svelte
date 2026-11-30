<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/stores';
	import DetailHeader from '$lib/components/common/DetailHeader.svelte';
	import DebtForm from '$lib/components/debts/DebtForm.svelte';
	import FormPageSkeleton from '$lib/components/common/FormPageSkeleton.svelte';
	import EditFormSheet from '$lib/components/common/EditFormSheet.svelte';
	import { createIsMobileOverlay } from '$lib/composables/use-media-query.svelte';
	import DebtSummaryPreview from '$lib/components/debts/DebtSummaryPreview.svelte';
	import * as Card from '$lib/components/ui/card';
	import { toast } from '$lib/toast';
	import { formatCurrency, formatDateShort, formatPercentage, formatText } from '$lib/format';
	import { normalizeDebtFees } from '$lib/debt-calculations';
	import type { DebtWithInvestorAndPeriods, Investor } from '$lib/types';
	import { toDateKey } from '$lib/dates/business-date';

	interface Props {
		initialDebt: DebtWithInvestorAndPeriods;
		investors: Investor[];
		canManage?: boolean;
	}

	let { initialDebt, investors, canManage = true }: Props = $props();

	let debt = $state<DebtWithInvestorAndPeriods>(initialDebt);
	let isEditing = $state($page.url.searchParams.get('edit') === '1' && canManage);
	let editSubmitting = $state(false);
	const mobile = createIsMobileOverlay(
		typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false
	);
	const editFormId = $derived(`debt-detail-edit-${debt.id}`);

	$effect(() => mobile.init());

	const fees = $derived(debt.additionalFees ?? []);
	const debtDate = $derived(
		debt.date instanceof Date
			? toDateKey(debt.date)
			: String(debt.date).split('T')[0]
	);

	async function refreshDebt() {
		try {
			const response = await fetch(`/api/debts/${debt.id}`);
			if (!response.ok) throw new Error('Failed to fetch bank loan');
			debt = (await response.json()) as DebtWithInvestorAndPeriods;
		} catch (error) {
			console.error('Error refreshing debt:', error);
		}
	}

	async function handleDelete() {
		const response = await fetch(`/api/debts/${debt.id}`, { method: 'DELETE' });
		if (!response.ok) throw new Error('Failed to delete');
		toast.success('Bank loan deleted');
		await goto('/debts');
	}
</script>

{#if isEditing && !mobile.matches}
	<div class="mx-auto max-w-4xl">
		{#if investors.length === 0}
			<FormPageSkeleton />
		{:else}
		{#key debt.id}
			<DebtForm
				{investors}
				existingDebt={debt}
				initialInterestPeriods={debt.interestPeriods}
				onSuccess={async () => {
					isEditing = false;
					await refreshDebt();
				}}
				onCancel={() => (isEditing = false)}
				onPaymentsChange={refreshDebt}
			/>
		{/key}
		{/if}
	</div>
{:else}
	<div class="dashboard-form max-w-4xl">
		<DetailHeader
			title={debt.name}
			description={`Investor: ${formatText(debt.investor.name)}`}
			backLabel="Back to Bank Loans"
			onBack={() => goto('/debts')}
			onEdit={canManage ? () => (isEditing = true) : undefined}
			onDelete={handleDelete}
			canEdit={canManage}
			canDelete={canManage}
			deleteTitle="Delete bank loan?"
			deleteDescription={`This will permanently delete "${debt.name}".`}
			showPriceToggle={false}
		/>

		<section class="hero-dark p-5 lg:p-6" aria-label="Bank Loan Summary">
			<div class="flex items-start justify-between gap-3">
				<p class="text-[13px] font-medium text-white/70">Principal</p>
				<span
					class="rounded-full bg-white/12 px-2.5 py-1 text-[11px] leading-none font-semibold capitalize"
				>
					{debt.interestInterval}
				</span>
			</div>
			<p
				class="mt-1 text-[1.875rem] leading-tight font-extrabold break-all tabular-nums lg:text-[2.25rem]"
			>
				{formatCurrency(debt.amount)}
			</p>
			<dl class="mt-5 grid grid-cols-3 gap-2 lg:gap-3">
				<div class="min-w-0 rounded-2xl bg-white/10 px-2.5 py-2.5 sm:px-3">
					<dt class="truncate text-[11px] text-white/65">Interest Rate</dt>
					<dd class="mt-0.5 truncate text-[13px] font-bold sm:text-sm tabular-nums">
						{formatPercentage(Number(debt.interestRate), 2)}
					</dd>
				</div>
				<div class="min-w-0 rounded-2xl bg-white/10 px-2.5 py-2.5 sm:px-3">
					<dt class="truncate text-[11px] text-white/65">Duration</dt>
					<dd class="mt-0.5 truncate text-[13px] font-bold sm:text-sm">{debt.durationMonths} months</dd>
				</div>
				<div class="min-w-0 rounded-2xl bg-white/10 px-2.5 py-2.5 sm:px-3">
					<dt class="truncate text-[11px] text-white/65">Start Date</dt>
					<dd class="mt-0.5 truncate text-[13px] font-bold sm:text-sm">{formatDateShort(debt.date)}</dd>
				</div>
			</dl>
		</section>

		{#if fees.length > 0 || debt.notes}
			<Card.Root>
				<Card.Content class="space-y-4">
					{#if fees.length > 0}
						<div class="space-y-2">
							<p class="section-label">Additional Fees</p>
							<div class="divide-y divide-border">
								{#each fees as fee, index (index)}
									<div class="flex justify-between gap-3 py-2.5 text-sm first:pt-0 last:pb-0">
										<span>{fee.label}</span>
										<span class="font-semibold tabular-nums">{formatCurrency(fee.amount)}</span>
									</div>
								{/each}
							</div>
						</div>
					{/if}
					{#if debt.notes}
						<div class="space-y-1">
							<p class="section-label">Notes</p>
							<p class="text-sm text-muted-foreground">{debt.notes}</p>
						</div>
					{/if}
				</Card.Content>
			</Card.Root>
		{/if}

		<DebtSummaryPreview
			principal={String(debt.amount)}
			interestRate={String(debt.interestRate)}
			interestInterval={debt.interestInterval}
			{debtDate}
			durationMonths={debt.durationMonths}
			additionalFees={normalizeDebtFees(fees)}
			interestPeriods={debt.interestPeriods}
			onPaymentsChange={canManage ? refreshDebt : undefined}
		/>
	</div>
{/if}

{#if isEditing && mobile.matches}
	<EditFormSheet
		open={true}
		onOpenChange={(open) => {
			if (!open) isEditing = false;
		}}
		title={formatText(debt.name)}
		formId={editFormId}
		isSubmitting={editSubmitting}
		isEditMode={true}
		submitLabel={editSubmitting ? 'Saving...' : 'Save Changes'}
	>
		{#if investors.length === 0}
			<FormPageSkeleton showHeader={false} />
		{:else}
			{#key debt.id}
				<DebtForm
					{investors}
					existingDebt={debt}
					initialInterestPeriods={debt.interestPeriods}
					formId={editFormId}
					showFormHeader={false}
					bind:isSubmitting={editSubmitting}
					onSuccess={async () => {
						isEditing = false;
						await refreshDebt();
					}}
					onCancel={() => (isEditing = false)}
					onPaymentsChange={refreshDebt}
				/>
			{/key}
		{/if}
	</EditFormSheet>
{/if}
