<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import {
		formatCurrency,
		formatPercentage,
		formatText,
		formatCount
	} from '$lib/format';
	import { getLoanStatusBadge } from '$lib/badge-config';
	import type { LoanStatus } from '$lib/types';
	import { ODD_LAST_TWO_COL_GRID } from '$lib/summary-grid';
	import { cn } from '$lib/utils';

	interface Props {
		totalPrincipal: number;
		averageRate: number;
		totalInterest: number;
		totalAmount: number;
		totalReceived?: number;
		totalBalance?: number;
		uniqueInvestors: number;
		borrowerCount?: number;
		status?: LoanStatus;
		balance?: number;
		title?: string;
		/** Borrower commission (separate from loan interest / total amount). */
		profit?: number;
		profitRate?: number;
		profitType?: 'rate' | 'fixed';
		/** When set with signingTotal > 0, shows contacts signed (e.g. 1/3). */
		signingSigned?: number | null;
		signingTotal?: number | null;
		onRecordPayment?: () => void;
		/** Orange balance hero above the figures grid (loan detail). */
		hero?: boolean;
	}

	let {
		totalPrincipal,
		averageRate,
		totalInterest,
		totalAmount,
		totalReceived = 0,
		totalBalance = 0,
		uniqueInvestors,
		borrowerCount = 0,
		status,
		balance,
		title = 'Summary',
		profit,
		profitRate,
		profitType,
		signingSigned = null,
		signingTotal = null,
		onRecordPayment,
		hero = true
	}: Props = $props();

	const receivedPercent = $derived(
		totalAmount > 0 ? Math.min(100, Math.max(0, (totalReceived / totalAmount) * 100)) : 0
	);

	const showSigningProgress = $derived(
		signingTotal != null && signingTotal > 0 && signingSigned != null
	);
	const signingComplete = $derived(
		showSigningProgress && signingSigned === signingTotal
	);

	const rateDisplay = $derived(
		totalPrincipal > 0
			? formatPercentage(averageRate)
			: totalInterest > 0
				? formatText('Fixed')
				: formatPercentage(0)
	);

	const profitRateDisplay = $derived(
		profitType === 'fixed' ? formatText('Fixed') : formatPercentage(profitRate ?? 0)
	);
</script>

{#snippet cell(label: string, value: string, extraClass?: string)}
	<div class="dashboard-metric-cell">
		<p class="text-caption mb-1">{label}</p>
		<p class={cn('text-sm font-bold break-all tabular-nums', extraClass)}>{value}</p>
	</div>
{/snippet}

{#snippet detailCells()}
	{@render cell('Total Principal', formatCurrency(totalPrincipal))}
	{@render cell('Total rate', rateDisplay)}
	{@render cell('Total Interest', formatCurrency(totalInterest))}
	{#if !hero}
		{@render cell('Total Amount', formatCurrency(totalAmount))}
	{/if}
	{#if profit !== undefined}
		{@render cell('Commission Rate', profitRateDisplay)}
		{@render cell('Commission', formatCurrency(profit))}
	{/if}
	{#if !hero}
		{@render cell('Total Received', formatCurrency(totalReceived))}
		{@render cell('Total Balance', formatCurrency(totalBalance))}
	{/if}
	{@render cell('Investors', formatCount(uniqueInvestors))}
	{@render cell('Borrowers', formatCount(borrowerCount))}
	{#if showSigningProgress}
		{@render cell(
			'Contacts signed',
			`${signingSigned}/${signingTotal}`,
			signingComplete ? 'text-success' : 'text-warning'
		)}
	{/if}
	{#if status && !hero}
		<div class="dashboard-metric-cell">
			<p class="text-caption mb-1">Status</p>
			<Badge
				variant={getLoanStatusBadge(status).variant}
				class="{getLoanStatusBadge(status)
					.className} h-auto max-w-full py-1 text-[11px] leading-tight !whitespace-normal"
			>
				{formatText(status)}
			</Badge>
		</div>
	{/if}
	{#if balance !== undefined && balance > 0}
		{@render cell('Unfunded', formatCurrency(balance))}
	{/if}
{/snippet}

{#if hero}
	<div class="space-y-4">
		<section class="hero-orange p-5 lg:p-6" aria-label={title}>
			<div class="relative z-10 space-y-4">
				<div class="dashboard-metric-cell hero-metric">
					<div class="flex items-start justify-between gap-3">
						<p class="text-[13px] font-medium text-white/85">Total Balance</p>
						{#if status}
							<span
								class="rounded-full bg-white px-2.5 py-1 text-[11px] leading-none font-bold text-[#17181c]"
							>
								<span class="sr-only">Status: </span>{formatText(status)}
							</span>
						{/if}
					</div>
					<p
						class="mt-1 text-[1.875rem] leading-tight font-extrabold break-all tabular-nums lg:text-[2.25rem]"
					>
						{formatCurrency(totalBalance)}
					</p>
				</div>

				<div class="space-y-2">
					<div
						class="h-2 overflow-hidden rounded-full bg-white/25"
						role="progressbar"
						aria-label="Collected"
						aria-valuemin={0}
						aria-valuemax={100}
						aria-valuenow={Math.round(receivedPercent)}
					>
						<div class="h-full rounded-full bg-white" style="width: {receivedPercent}%"></div>
					</div>
					<p class="text-xs font-medium text-white/85 tabular-nums">
						{Math.round(receivedPercent)}% collected
					</p>
				</div>

				<div class="grid grid-cols-2 gap-2.5 lg:gap-3">
					<div class="dashboard-metric-cell hero-metric hero-glass px-3.5 py-3">
						<p class="mb-1 text-xs font-medium text-white/85">Total Amount</p>
						<p class="text-[15px] font-bold break-all tabular-nums lg:text-base">
							{formatCurrency(totalAmount)}
						</p>
					</div>
					<div class="dashboard-metric-cell hero-metric hero-glass px-3.5 py-3">
						<p class="mb-1 text-xs font-medium text-white/85">Total Received</p>
						<p class="text-[15px] font-bold break-all tabular-nums lg:text-base">
							{formatCurrency(totalReceived)}
						</p>
					</div>
				</div>

				{#if onRecordPayment}
					<Button
						type="button"
						variant="secondary"
						size="lg"
						class="w-full border-0 bg-white text-primary-strong shadow-[0_8px_18px_-10px_rgb(120_40_0/0.45)] hover:bg-white/90 sm:w-auto"
						onclick={onRecordPayment}
					>
						Record payment
					</Button>
				{/if}
			</div>
		</section>

		<Card.Root>
			<Card.Header>
				<Card.Title>Figures</Card.Title>
			</Card.Header>
			<Card.Content>
				<div class={cn(ODD_LAST_TWO_COL_GRID, 'grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4')}>
					{@render detailCells()}
				</div>
			</Card.Content>
		</Card.Root>
	</div>
{:else}
	<Card.Root>
		<Card.Header>
			<Card.Title>{title}</Card.Title>
		</Card.Header>
		<Card.Content class="space-y-4">
			<div class={cn(ODD_LAST_TWO_COL_GRID, 'grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4')}>
				{@render detailCells()}
			</div>
			{#if onRecordPayment}
				<div class="flex justify-end border-t border-border/50 pt-3">
					<Button type="button" size="sm" onclick={onRecordPayment}>Record payment</Button>
				</div>
			{/if}
		</Card.Content>
	</Card.Root>
{/if}
