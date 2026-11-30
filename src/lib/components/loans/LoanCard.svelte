<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import { Checkbox } from '$lib/components/ui/checkbox';
	import ResponsiveOverflowMenu from '$lib/components/common/ResponsiveOverflowMenu.svelte';
	import { Button } from '$lib/components/ui/button';
	import { createLoanActionItems } from '$lib/components/common/action-buttons';
	import {
		activateGridCard,
		handleGridCardKeydown
	} from '$lib/components/common/grid-list-card-mobile';
	import { Car, CalendarClock, FileText, Handshake, LandPlot, MoreVertical } from 'lucide-svelte';
	import {
		formatCurrency,
		formatDateVeryShort,
		formatPercentage,
		formatText
	} from '$lib/format';
	import { calculateTransactionStats } from '$lib/calculations';
	import {
		normalizeCommissionType,
		parseCommissionValue
	} from '$lib/commission';
	import { partyCommissionAmountForLoan } from '$lib/loan-list-summary';
	import { getLoanStatusBadge, getLoanTypeBadge } from '$lib/badge-config';
	import { cn } from '$lib/utils';
	import type { LoanWithInvestors } from '$lib/types';
	import GroupBadgeList from '$lib/components/groups/GroupBadgeList.svelte';
	import type { GroupChipSelection } from '$lib/components/groups/types';
	import { SHOW_GROUPS_UI } from '$lib/feature-flags';
	import {
		badgesForLoan,
		loanGroupIds,
		type GroupsIndexItem
	} from '$lib/groups/loan-group-filter';
	import { page } from '$app/state';
	import LoanPendingSignBadge from '$lib/components/loans/LoanPendingSignBadge.svelte';

	interface Props {
		loan: LoanWithInvestors;
		onQuickView?: (loan: LoanWithInvestors) => void;
		onEdit?: (loan: LoanWithInvestors) => void;
		onAddPayment?: (loan: LoanWithInvestors) => void;
		onAddReceivedPayment?: (loan: LoanWithInvestors) => void;
		onDuplicate?: (loan: LoanWithInvestors) => void;
		onContractDetails?: (loan: LoanWithInvestors) => void;
		onAddCommission?: (loan: LoanWithInvestors) => void;
		onDelete?: (loan: LoanWithInvestors) => void;
		onRemoveFromGroup?: (loan: LoanWithInvestors) => void;
		onGroupFilter?: (selection: Exclude<GroupChipSelection, 'all'>) => void;
		hideGroupBadges?: boolean;
		/** Commissioned tab: show the viewer's commission instead of loan interest. */
		showCommissionMetrics?: boolean;
		selectable?: boolean;
		selected?: boolean;
		onSelectedChange?: (selected: boolean) => void;
	}

	let {
		loan,
		onQuickView,
		onEdit,
		onAddPayment,
		onAddReceivedPayment,
		onDuplicate,
		onContractDetails,
		onAddCommission,
		onDelete,
		onRemoveFromGroup,
		onGroupFilter,
		hideGroupBadges = false,
		showCommissionMetrics = false,
		selectable = false,
		selected = false,
		onSelectedChange
	}: Props = $props();

	const stats = $derived(calculateTransactionStats(loan.loanInvestors));
	const commissionType = $derived(
		normalizeCommissionType(loan.myCommission?.profitType ?? 'rate')
	);
	const commissionValue = $derived(
		parseCommissionValue(loan.myCommission?.profitValue ?? '0')
	);
	const commissionAmount = $derived(
		showCommissionMetrics ? partyCommissionAmountForLoan(loan) : 0
	);
	const addedByRule = $derived(
		(loan as LoanWithInvestors & { groupSource?: string }).groupSource === 'rule'
	);
	const groupsIndex = $derived(
		((page.data as { groupsIndex?: GroupsIndexItem[] }).groupsIndex ?? []) as GroupsIndexItem[]
	);
	const showGroupRow = $derived(SHOW_GROUPS_UI && !hideGroupBadges);
	const groupBadges = $derived(showGroupRow ? badgesForLoan(loan, groupsIndex) : []);
	const isUngrouped = $derived(showGroupRow && loanGroupIds(loan).length === 0);

	const actionItems = $derived(
		createLoanActionItems({
			onEdit: onEdit ? () => onEdit(loan) : undefined,
			onAddPayment: onAddPayment ? () => onAddPayment(loan) : undefined,
			onAddReceivedPayment: onAddReceivedPayment ? () => onAddReceivedPayment(loan) : undefined,
			onDuplicate: onDuplicate ? () => onDuplicate(loan) : undefined,
			showDuplicate: Boolean(onDuplicate),
			onContractDetails: onContractDetails ? () => onContractDetails(loan) : undefined,
			onAddCommission: onAddCommission ? () => onAddCommission(loan) : undefined,
			onDelete: onDelete ? () => onDelete(loan) : undefined,
			onRemoveFromGroup: onRemoveFromGroup ? () => onRemoveFromGroup(loan) : undefined
		})
	);

	const loanCardIgnoreSelectors = ['[data-loan-card-select]'];

	function handleCardActivate(event: MouseEvent | KeyboardEvent) {
		activateGridCard(
			event,
			() => {
				if (selectable) {
					onSelectedChange?.(!selected);
					return;
				}
				onQuickView?.(loan);
			},
			loanCardIgnoreSelectors
		);
	}

	const cardInteractive = $derived(Boolean(onQuickView || selectable));

	const TypeIcon = $derived(
		loan.type === 'OR/CR'
			? Car
			: loan.type === 'Lot Title'
				? LandPlot
				: loan.type === 'Agent'
					? Handshake
					: FileText
	);
</script>

<Card.Root
	class={cn(
		'relative flex h-full flex-col overflow-hidden transition-[border-color,box-shadow] hover:border-primary/25 hover:shadow-[var(--shadow-elevated-lg)]',
		cardInteractive && 'cursor-pointer native-press',
		selected && 'surface-selected'
	)}
>
	{#if cardInteractive}
		<button
			type="button"
			class="absolute inset-0 z-0 rounded-[inherit]"
			aria-label="Open {formatText(loan.loanName)}"
			onclick={handleCardActivate}
			onkeydown={(event) => handleGridCardKeydown(event, handleCardActivate)}
		></button>
	{/if}
	<Card.Header class="pointer-events-none relative z-10 px-4 pt-4 pb-0">
		{#if actionItems.length > 0}
			<div
				class="pointer-events-auto absolute top-3 right-2 z-20"
				data-grid-card-actions
				onclick={(event) => event.stopPropagation()}
				onkeydown={(event) => event.stopPropagation()}
			>
				<ResponsiveOverflowMenu items={actionItems} ariaLabel="More actions" sheetTitle="Actions">
					{#snippet trigger({ props })}
						<Button
							{...props}
							variant="ghost"
							size="sm"
							title="More actions"
							aria-label="More actions"
							class="touch-target min-h-11 min-w-11 shrink-0 rounded-full px-0 text-muted-foreground"
						>
							<MoreVertical />
						</Button>
					{/snippet}
				</ResponsiveOverflowMenu>
			</div>
		{/if}
		<div
			class={cn(
				'flex min-w-0 items-center gap-3',
				actionItems.length > 0 && 'pr-10'
			)}
		>
			{#if selectable}
				<div
					class="pointer-events-auto shrink-0 pt-0.5"
					data-loan-card-select
					onclick={(event) => event.stopPropagation()}
				>
					<Checkbox
						checked={selected}
						onCheckedChange={(value) => onSelectedChange?.(Boolean(value))}
						aria-label={`Select ${loan.loanName}`}
					/>
				</div>
			{/if}
			<span class="icon-tile" aria-hidden="true">
				<TypeIcon />
			</span>
			<div class="min-w-0 flex-1">
				<Card.Title class="truncate text-[15px]">
					{formatText(loan.loanName)}
				</Card.Title>
				<p class="truncate text-[13px] text-muted-foreground">
					{formatText(loan.type)} · {showCommissionMetrics
						? commissionType === 'fixed'
							? 'Fixed'
							: formatPercentage(commissionValue)
						: formatPercentage(stats.averageRate)}
				</p>
			</div>
		</div>
		{#if addedByRule}
			<Badge variant="secondary" class="mt-2 w-fit text-[10px]">Added by rule</Badge>
		{/if}
		<div class="mt-3 flex min-w-0 flex-wrap items-center gap-1.5">
			{#if showGroupRow && groupBadges.length > 0}
				<div class="pointer-events-auto">
					<GroupBadgeList
						groups={groupBadges}
						onBadgeClick={(group, event) => {
							event.preventDefault();
							event.stopPropagation();
							onGroupFilter?.(group.id);
						}}
					/>
				</div>
			{:else if showGroupRow && isUngrouped}
				<button
					type="button"
					class="pointer-events-auto inline-flex max-w-full min-w-0 shrink-0 cursor-pointer items-center gap-1.5 rounded-md bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground native-press"
					onclick={(event) => {
						event.preventDefault();
						event.stopPropagation();
						onGroupFilter?.('ungrouped');
					}}
				>
					<span
						class="size-2 shrink-0 rounded-full bg-muted-foreground/40"
						aria-hidden="true"
					></span>
					<span class="truncate">Ungrouped</span>
				</button>
			{/if}
			<Badge
				variant={getLoanStatusBadge(loan.status).variant}
				class={cn('shrink-0 text-[11px]', getLoanStatusBadge(loan.status).className)}
			>
				{formatText(loan.status)}
			</Badge>
			<Badge
				variant={getLoanTypeBadge(loan.type).variant}
				class={cn('sr-only shrink-0 text-[11px]', getLoanTypeBadge(loan.type).className)}
			>
				{formatText(loan.type)}
			</Badge>
			<div class="pointer-events-auto">
				<LoanPendingSignBadge
					{loan}
					class="mt-0 shrink-0"
					onOpenContractDetails={onContractDetails ? () => onContractDetails(loan) : undefined}
				/>
			</div>
		</div>
	</Card.Header>
	<Card.Content class="pointer-events-none relative z-10 flex flex-1 flex-col gap-3 px-4 pt-3 pb-4">
		<div class="flex items-end justify-between gap-3">
			<div class="min-w-0">
				<p class="text-caption">Total amount</p>
				<p class="truncate text-lg leading-tight font-extrabold tracking-tight tabular-nums">
					{formatCurrency(stats.total)}
				</p>
			</div>
			<div class="min-w-0 text-right">
				<p class="text-caption">{showCommissionMetrics ? 'Commission' : 'Interest'}</p>
				<p class="truncate text-[15px] leading-tight font-bold text-success tabular-nums">
					{showCommissionMetrics
						? formatCurrency(commissionAmount)
						: formatCurrency(stats.totalInterest)}
				</p>
			</div>
		</div>
		<div
			class="mt-auto flex items-center gap-1.5 border-t border-border pt-3 text-[13px] text-muted-foreground"
		>
			<CalendarClock class="size-4 shrink-0" aria-hidden="true" />
			<span>Due {formatDateVeryShort(loan.dueDate)}</span>
		</div>
	</Card.Content>
</Card.Root>
