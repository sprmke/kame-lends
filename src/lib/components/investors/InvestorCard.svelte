<script lang="ts">
	import GridListCardShell from '$lib/components/common/GridListCardShell.svelte';
	import PartyCardHeader from '$lib/components/common/PartyCardHeader.svelte';
	import StatStrip from '$lib/components/common/StatStrip.svelte';
	import { createRowActionItems } from '$lib/components/common/action-buttons';
	import { formatCurrencyCompact, formatPercentage, formatText } from '$lib/format';
	import { calculateAverageRate, calculateInvestorStats } from '$lib/calculations';
	import type { InvestorWithLoans } from '$lib/types';

	interface Props {
		investor: InvestorWithLoans;
		viewHref?: string;
		onQuickView?: (investor: InvestorWithLoans) => void;
		onEdit?: (investor: InvestorWithLoans) => void;
		onDelete?: (investor: InvestorWithLoans) => void;
	}

	let {
		investor,
		viewHref = `/investors/${investor.id}`,
		onQuickView,
		onEdit,
		onDelete
	}: Props = $props();

	const stats = $derived(calculateInvestorStats(investor));
	const avgRate = $derived(calculateAverageRate(investor.loanInvestors));

	const actionItems = $derived(
		createRowActionItems({
			onEdit: onEdit ? () => onEdit(investor) : undefined,
			onDelete: onDelete ? () => onDelete(investor) : undefined
		})
	);
</script>

<GridListCardShell
	{viewHref}
	{actionItems}
	openLabel="Open {formatText(investor.name)}"
	onQuickView={onQuickView ? () => onQuickView(investor) : undefined}
>
	{#snippet header()}
		<PartyCardHeader name={investor.name} subtitle={investor.email} />
	{/snippet}
	<StatStrip
		items={[
			{ label: 'Capital', value: formatCurrencyCompact(stats.totalCapital) },
			{ label: 'Total rate', value: formatPercentage(avgRate) }
		]}
	/>
</GridListCardShell>
