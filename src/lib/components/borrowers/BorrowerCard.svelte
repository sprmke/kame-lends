<script lang="ts">
	import GridListCardShell from '$lib/components/common/GridListCardShell.svelte';
	import PartyCardHeader from '$lib/components/common/PartyCardHeader.svelte';
	import StatStrip from '$lib/components/common/StatStrip.svelte';
	import { createRowActionItems } from '$lib/components/common/action-buttons';
	import { formatText } from '$lib/format';
	import type { BorrowerWithLoans } from '$lib/types';

	interface Props {
		borrower: BorrowerWithLoans;
		viewHref?: string;
		onQuickView?: (borrower: BorrowerWithLoans) => void;
		onEdit?: (borrower: BorrowerWithLoans) => void;
		onDelete?: (borrower: BorrowerWithLoans) => void;
	}

	let {
		borrower,
		viewHref = `/borrowers/${borrower.id}`,
		onQuickView,
		onEdit,
		onDelete
	}: Props = $props();

	const actionItems = $derived(
		createRowActionItems({
			onEdit: onEdit ? () => onEdit(borrower) : undefined,
			onDelete: onDelete ? () => onDelete(borrower) : undefined
		})
	);

	const loanCount = $derived(borrower.loans?.length ?? 0);
</script>

<GridListCardShell
	{viewHref}
	{actionItems}
	openLabel="Open {formatText(borrower.name)}"
	onQuickView={onQuickView ? () => onQuickView(borrower) : undefined}
>
	{#snippet header()}
		<PartyCardHeader name={borrower.name} subtitle={borrower.email || 'No email'} />
	{/snippet}
	<StatStrip
		items={[
			{ label: 'Contact', value: borrower.contactNumber ? formatText(borrower.contactNumber) : '-' },
			{ label: 'Loans', value: loanCount }
		]}
	/>
</GridListCardShell>
