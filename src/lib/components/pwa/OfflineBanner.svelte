<script lang="ts">
	import { cn } from '$lib/utils';

	interface Props {
		offline: boolean;
		asOf?: string | null;
	}

	let { offline, asOf = null }: Props = $props();
</script>

{#if offline}
	<div
		class={cn(
			'fixed inset-x-0 z-[45] border-b border-warning/30 bg-warning-soft px-4 py-2 text-center text-sm font-medium text-warning',
			'bottom-[calc(4.75rem+var(--safe-area-bottom))] lg:bottom-0'
		)}
		role="status"
	>
		{asOf ? `Offline. Saved data from ${asOf}.` : 'Offline. Showing saved data.'}
	</div>
{/if}
