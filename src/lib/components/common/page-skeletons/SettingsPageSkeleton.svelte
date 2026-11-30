<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import ListPageHeaderSkeleton from './ListPageHeaderSkeleton.svelte';
</script>

<div aria-busy="true" aria-label="Loading settings" class="dashboard-stack" role="status">
	<ListPageHeaderSkeleton actionCount={0} />

	<section class="hero-orange flex items-center gap-4 p-5 lg:p-6" aria-hidden="true">
		<Skeleton class="size-16 shrink-0 rounded-full bg-white/30 ring-4 ring-white/30" />
		<div class="min-w-0 flex-1 space-y-2">
			<Skeleton class="h-5 w-40 max-w-full bg-white/35" />
			<Skeleton class="h-3.5 w-52 max-w-full bg-white/25" />
			<Skeleton class="h-6 w-24 rounded-full bg-white/90" />
		</div>
	</section>

	<nav class="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0" aria-hidden="true">
		{#each Array.from({ length: 4 }) as _, index (index)}
			<Skeleton class="h-9 w-24 shrink-0 rounded-full" />
		{/each}
	</nav>

	<p class="section-label pt-1">Workspace</p>

	{#each Array.from({ length: 4 }) as _, cardIndex (cardIndex)}
		<Card.Root>
			<Card.Header class="flex flex-row items-center justify-between gap-2 space-y-0">
				<div class="space-y-1">
					<Skeleton class="h-5 w-36 max-w-full" />
					{#if cardIndex === 0}
						<Skeleton class="h-3 w-56 max-w-full" />
					{/if}
				</div>
				<Skeleton class="h-9 w-24 shrink-0 rounded-xl" />
			</Card.Header>
			<Card.Content class="space-y-3">
				{#each Array.from({ length: cardIndex === 0 ? 2 : 3 }) as _, rowIndex (rowIndex)}
					<div
						class="flex flex-col gap-3 rounded-2xl border border-border/50 bg-muted/20 p-3 sm:flex-row sm:items-center sm:justify-between"
					>
						<div class="min-w-0 flex-1 space-y-1.5">
							<Skeleton class="h-4 w-40 max-w-full" />
							<Skeleton class="h-3 w-56 max-w-full" />
						</div>
						<Skeleton class="h-9 w-20 shrink-0 rounded-xl" />
					</div>
				{/each}
			</Card.Content>
		</Card.Root>
	{/each}
</div>
