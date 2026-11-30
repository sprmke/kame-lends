<script lang="ts">
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { SHOW_TRANSACTIONS_UI } from '$lib/feature-flags';
	import ListPageHeaderSkeleton from './page-skeletons/ListPageHeaderSkeleton.svelte';
	import ActivityCardsSkeleton from './page-skeletons/ActivityCardsSkeleton.svelte';

	const quickActionCount = SHOW_TRANSACTIONS_UI ? 6 : 5;
</script>

<div aria-busy="true" aria-label="Loading dashboard summary" class="space-y-6 md:space-y-8" role="status">
	<ListPageHeaderSkeleton actionCount={1} />

	<section class="hero-orange p-5 lg:p-7" aria-hidden="true">
		<div class="flex items-start justify-between gap-3">
			<div class="min-w-0 flex-1 space-y-2">
				<Skeleton class="h-3.5 w-16 bg-white/25" />
				<Skeleton class="h-9 w-44 max-w-full bg-white/30 lg:h-10 lg:w-56" />
			</div>
			<Skeleton class="size-11 shrink-0 rounded-full bg-white/20" />
		</div>
		<div
			class="hero-glass mt-5 divide-y divide-white/20 sm:grid sm:grid-cols-3 sm:gap-3 sm:divide-y-0 sm:rounded-none sm:border-0 sm:bg-transparent lg:mt-6"
		>
			{#each Array.from({ length: 3 }) as _, index (index)}
				<div
					class="flex min-w-0 items-center justify-between gap-2 px-3.5 py-2.5 sm:block sm:rounded-2xl sm:border sm:border-white/25 sm:bg-white/15 sm:py-3"
				>
					<Skeleton class="h-3 w-24 bg-white/25" />
					<Skeleton class="h-4 w-20 bg-white/30 sm:mt-2" />
				</div>
			{/each}
		</div>
	</section>

	<section class="space-y-3" aria-hidden="true">
		<p class="section-title">Quick add</p>
		<div class="no-scrollbar -mx-4 flex gap-3 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
			{#each Array.from({ length: quickActionCount }) as _, index (index)}
				<div class="flex w-[4.5rem] shrink-0 flex-col items-center gap-2 lg:w-24">
					<div
						class="surface-control flex size-16 items-center justify-center rounded-2xl lg:size-[4.5rem]"
					>
						<Skeleton class="size-12 rounded-xl" />
					</div>
					<Skeleton class="h-3.5 w-12" />
				</div>
			{/each}
		</div>
	</section>

	<section class="dashboard-section">
		<div class="dashboard-section-header">
			<div>
				<p class="section-eyebrow">Activity</p>
				<h2 class="dashboard-section-title">Needs attention</h2>
			</div>
		</div>
		<ActivityCardsSkeleton />
	</section>
</div>
