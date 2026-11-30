<script lang="ts">
	import GridListCardShell from '$lib/components/common/GridListCardShell.svelte';
	import PartyCardHeader from '$lib/components/common/PartyCardHeader.svelte';
	import StatStrip from '$lib/components/common/StatStrip.svelte';
	import { createRowActionItems } from '$lib/components/common/action-buttons';
	import { formatText } from '$lib/format';
	import { countWitnessedLoans } from '$lib/witness-loans';
	import type { WitnessWithLoans } from '$lib/types';

	interface Props {
		witness: WitnessWithLoans;
		viewHref?: string;
		onQuickView?: (witness: WitnessWithLoans) => void;
		onEdit?: (witness: WitnessWithLoans) => void;
		onDelete?: (witness: WitnessWithLoans) => void;
	}

	let {
		witness,
		viewHref = `/witnesses/${witness.id}`,
		onQuickView,
		onEdit,
		onDelete
	}: Props = $props();

	const actionItems = $derived(
		createRowActionItems({
			onEdit: onEdit ? () => onEdit(witness) : undefined,
			onDelete: onDelete ? () => onDelete(witness) : undefined
		})
	);

	const loanCount = $derived(countWitnessedLoans(witness));
</script>

<GridListCardShell
	{viewHref}
	{actionItems}
	openLabel="Open {formatText(witness.name)}"
	onQuickView={onQuickView ? () => onQuickView(witness) : undefined}
>
	{#snippet header()}
		<PartyCardHeader name={witness.name} subtitle={witness.email || 'No email'} />
	{/snippet}
	<StatStrip
		items={[
			{ label: 'Contact', value: witness.contactNumber ? formatText(witness.contactNumber) : '-' },
			{ label: 'Witnessed', value: loanCount }
		]}
	/>
</GridListCardShell>
