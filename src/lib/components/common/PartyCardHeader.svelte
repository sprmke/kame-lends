<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { formatText } from '$lib/format';

	interface Props {
		name: string;
		subtitle?: string | null;
	}

	let { name, subtitle }: Props = $props();

	const initials = $derived(
		formatText(name)
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase() ?? '')
			.join('') || '?'
	);
</script>

<div class="flex min-w-0 items-center gap-3">
	<span class="icon-tile text-sm font-bold" aria-hidden="true">{initials}</span>
	<div class="min-w-0">
		<Card.Title class="truncate text-[15px]">{formatText(name)}</Card.Title>
		{#if subtitle}
			<p class="truncate text-[13px] text-muted-foreground">{formatText(subtitle)}</p>
		{/if}
	</div>
</div>
