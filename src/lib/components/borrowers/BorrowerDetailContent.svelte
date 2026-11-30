<script lang="ts">
	import ContactInfoCard from '$lib/components/common/ContactInfoCard.svelte';
	import SummaryCard from '$lib/components/common/SummaryCard.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { formatDateVeryShort, formatText } from '$lib/format';
	import { getLoanStatusBadge, getLoanTypeBadge } from '$lib/badge-config';
	import { calculateBorrowerStats } from '$lib/calculations';
	import { buildTotalLotMetric } from '$lib/lot-utils';
	import { borrowerMetricDetails } from '$lib/summary-metric-details';
	import { BORROWER_DETAIL_SUMMARY_GRID } from '$lib/summary-grid';
	import { cn } from '$lib/utils';
	import { SHOW_GROUPS_UI } from '$lib/feature-flags';
	import { ChevronRight, FileText, Folders } from 'lucide-svelte';
	import type { BorrowerWithLoans } from '$lib/types';

	interface Props {
		borrower: BorrowerWithLoans;
		showHeader?: boolean;
		canManage?: boolean;
	}

	let { borrower, showHeader = true, canManage = true }: Props = $props();

	const loans = $derived(borrower.loans ?? []);
	const stats = $derived(calculateBorrowerStats(borrower));

	function groupTheseLoansHref(): string {
		const ids = [...new Set(loans.map((loan) => loan.id))].join(',');
		const params = new URLSearchParams({
			create: '1',
			borrowerId: String(borrower.id),
			name: borrower.name,
			loanIds: ids
		});
		return `/groups?${params.toString()}`;
	}
</script>

<div class="dashboard-stack">
	{#if showHeader}
		<div class="space-y-1">
			<h2 class="text-base font-medium tracking-tight">{formatText(borrower.name)}</h2>
		</div>
	{/if}

	{#if SHOW_GROUPS_UI && canManage && loans.length > 0}
		<div class="flex flex-wrap gap-2">
			<Button variant="outline" size="sm" href={groupTheseLoansHref()}>
				<Folders class="mr-2 h-4 w-4" />
				Group these loans
			</Button>
		</div>
	{/if}

	<ContactInfoCard
		name={borrower.name}
		email={borrower.email}
		contactNumber={borrower.contactNumber}
		address={borrower.address}
	/>

	{#if loans.length > 0}
		<SummaryCard
			class={BORROWER_DETAIL_SUMMARY_GRID}
			metrics={[
				{
					label: 'Active Balance',
					detail: borrowerMetricDetails.activeBalance,
					amount: stats.activePrincipal,
					subCount: stats.openLoans,
					subCountSuffix: ' open loans'
				},
				{
					label: 'Interest',
					detail: borrowerMetricDetails.interest,
					amount: stats.activeInterest,
					subValue: 'Open loans'
				},
				{
					label: 'Total Due',
					detail: borrowerMetricDetails.totalDue,
					amount: stats.activeTotal,
					subValue: 'Principal + interest'
				},
				{
					label: 'Overdue',
					detail: borrowerMetricDetails.overdue,
					amount: stats.overdueAmount,
					subCount: stats.overdueLoans,
					subCountSuffix: stats.overdueLoans === 1 ? ' loan' : ' loans',
					empty: stats.overdueLoans === 0,
					valueClassName: stats.overdueAmount > 0 ? 'text-chart-3' : undefined
				},
				{
					label: 'Completed',
					detail: borrowerMetricDetails.completed,
					value: String(stats.completedLoans),
					subValue: stats.completedLoans === 1 ? 'Loan closed' : 'Loans closed',
					empty: stats.completedLoans === 0
				},
				buildTotalLotMetric(stats.totalLot, stats.totalLotWithDepacto)
			]}
		/>
	{/if}

	{#if borrower.notes}
		<section class="surface-card space-y-1 p-4 sm:p-5">
			<h3 class="section-label">Notes</h3>
			<p class="text-sm whitespace-pre-wrap">{borrower.notes}</p>
		</section>
	{/if}

	<div class="space-y-3">
		<h3 class="section-label">Loans ({loans.length})</h3>
		{#if loans.length === 0}
			<div class="surface-card flex flex-col items-center gap-3 px-4 py-8 text-center">
				<span class="icon-tile" aria-hidden="true"><FileText /></span>
				<p class="text-sm text-muted-foreground">No loans yet</p>
			</div>
		{:else}
			<div class="list-group">
				{#each loans as loan (loan.id)}
					<a href="/loans/{loan.id}" class="list-row">
						<span class="icon-tile-sm" aria-hidden="true"><FileText /></span>
						<div class="min-w-0 flex-1 space-y-1">
							<p class="truncate text-[15px] font-semibold">{formatText(loan.loanName)}</p>
							<div class="flex flex-wrap items-center gap-1.5">
								<span class="text-xs text-muted-foreground">
									Due {formatDateVeryShort(loan.dueDate)}
								</span>
								<Badge
									variant={getLoanTypeBadge(loan.type).variant}
									class={cn('text-[10px]', getLoanTypeBadge(loan.type).className)}
								>
									{loan.type}
								</Badge>
								<Badge
									variant={getLoanStatusBadge(loan.status).variant}
									class={cn('text-[10px]', getLoanStatusBadge(loan.status).className)}
								>
									{loan.status}
								</Badge>
							</div>
						</div>
						<ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
					</a>
				{/each}
			</div>
		{/if}
	</div>
</div>
