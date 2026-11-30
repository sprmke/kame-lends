<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import * as Collapsible from '$lib/components/ui/collapsible';
	import { ArrowUpRight, ChevronDown, Wallet } from 'lucide-svelte';
	import { cn } from '$lib/utils';
	import { formatCurrency, formatDate, formatText } from '$lib/format';
	import ReceiptThumbnails from '$lib/components/common/ReceiptThumbnails.svelte';
	import {
		type InvestorMetrics,
		type InvestorTransactionDisplay,
		formatCount
	} from './investor-transactions-helpers';

	interface Props {
		transactions: InvestorTransactionDisplay[];
		metrics: InvestorMetrics;
		open: boolean;
		onOpenChange: (open: boolean) => void;
		canMutate: boolean;
		loanId?: number;
		payingTransactions: Set<number | string>;
		onPay: (transactionId: number | string) => void;
	}

	let {
		transactions,
		metrics,
		open,
		onOpenChange,
		canMutate,
		loanId,
		payingTransactions,
		onPay
	}: Props = $props();
</script>

<section
	class="overflow-hidden rounded-2xl bg-muted/70"
	aria-label="Principal disbursements"
>
	<Collapsible.Root {open} {onOpenChange}>
		<Collapsible.Trigger
			class="flex min-h-14 w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
		>
			<div
				class="flex size-9 shrink-0 items-center justify-center rounded-xl bg-info-soft text-info"
			>
				<ArrowUpRight class="h-4 w-4" />
			</div>
			<div class="min-w-0 flex-1">
				<p class="mt-0.5 text-sm font-semibold">Disbursements</p>
				<p class="mt-0.5 text-xs text-muted-foreground">
					{metrics.principalCount === 1
						? `${formatCount(1)} payment`
						: `${formatCount(metrics.principalCount)} payments`} · Total {formatCurrency(
						metrics.totalCapital
					)}
				</p>
			</div>
			<ChevronDown
				class={cn(
					'h-5 w-5 shrink-0 text-muted-foreground transition-transform duration-200',
					open && 'rotate-180'
				)}
			/>
		</Collapsible.Trigger>
		<Collapsible.Content>
			<div class="space-y-2 px-2.5 pb-2.5">
				{#each transactions as transaction, index (transaction.id ?? `t-${index}`)}
					{@const capital = parseFloat(transaction.amount) || 0}
					{@const isUnpaid = !transaction.isPaid}
					<div
						class={cn(
							'rounded-xl bg-card p-3.5',
							isUnpaid && 'bg-warning-soft'
						)}
					>
						<div class="flex items-center justify-between gap-3">
							<div class="flex min-w-0 items-center gap-2.5">
								<ArrowUpRight class="h-4 w-4 shrink-0 text-muted-foreground" />
								<div class="min-w-0">
									<p class="text-[11px] font-medium text-muted-foreground">Sent date</p>
									<p class="mt-0.5 text-sm font-semibold">
										{formatDate(transaction.sentDate)}
									</p>
								</div>
							</div>
							<div class="flex shrink-0 items-center gap-2">
								{#if isUnpaid}
									<Badge
										class="h-4 border-warning/30 bg-warning-soft px-1.5 py-0 text-[10px] text-warning"
									>
										Pending
									</Badge>
								{/if}
								<p class="text-sm font-bold tabular-nums">{formatCurrency(capital)}</p>
							</div>
						</div>
						{#if canMutate && isUnpaid && loanId && typeof transaction.id === 'number'}
							<Button
								size="sm"
								onclick={() => onPay(transaction.id!)}
								disabled={payingTransactions.has(transaction.id!)}
								variant="warning"
								class="mt-3 w-full"
							>
								<Wallet class="mr-1.5 h-3 w-3" />
								{payingTransactions.has(transaction.id!) ? 'Paying…' : 'Mark as Paid'}
							</Button>
						{/if}
						<ReceiptThumbnails receipts={transaction.receipts ?? []} />
						{#if transaction.notes?.trim()}
							<p class="mt-2 whitespace-pre-wrap text-xs text-muted-foreground">
								{formatText(transaction.notes)}
							</p>
						{/if}
					</div>
				{/each}
			</div>
		</Collapsible.Content>
	</Collapsible.Root>
</section>
