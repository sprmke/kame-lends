<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { cn } from '$lib/utils';

	interface Props {
		class?: string;
		/** Match cards that show a pill under the value. */
		sub?: boolean;
	}

	let { class: className, sub = false }: Props = $props();
</script>

<Card.Root class={cn('min-w-0 surface-card-interactive', className)}>
	<Card.Content
		class={cn(
			'flex h-full w-full min-w-0 flex-col gap-3 p-4 md:p-5',
			sub && 'min-h-28 md:min-h-[7.5rem]'
		)}
	>
		<div class="flex items-start justify-between gap-2">
			<Skeleton class="size-10 shrink-0 rounded-xl" />
			<Skeleton class="size-7 shrink-0 rounded-full" />
		</div>
		<div class="min-w-0 space-y-1">
			<Skeleton class="h-6 w-28 max-w-full lg:h-7" />
			<Skeleton class="h-3.5 w-20 max-w-full" />
		</div>
		{#if sub}
			<Skeleton class="mt-auto h-6 w-24 rounded-full" />
		{/if}
	</Card.Content>
</Card.Root>
