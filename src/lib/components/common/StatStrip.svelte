<script lang="ts">
	import { cn } from '$lib/utils';

	interface Stat {
		label: string;
		value: string | number;
		class?: string;
	}

	interface Props {
		items: Stat[];
		class?: string;
	}

	let { items, class: className }: Props = $props();
</script>

<dl
	class={cn('grid divide-x divide-border rounded-2xl bg-muted/70 py-2.5', className)}
	style="grid-template-columns: repeat({items.length}, minmax(0, 1fr));"
>
	{#each items as item (item.label)}
		<div class="min-w-0 px-2.5 sm:px-3">
			<dt class="truncate text-[11px] font-medium text-muted-foreground">{item.label}</dt>
			<dd class={cn('truncate text-[13px] font-bold tabular-nums sm:text-sm', item.class)}>{item.value}</dd>
		</div>
	{/each}
</dl>
