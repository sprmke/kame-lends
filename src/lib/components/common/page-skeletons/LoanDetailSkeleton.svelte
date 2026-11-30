<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import DetailHeaderSkeleton from './DetailHeaderSkeleton.svelte';
	import SkeletonMetricCell from './SkeletonMetricCell.svelte';

	interface Props {
		variant?: 'page' | 'modal';
	}

	let { variant = 'page' }: Props = $props();
</script>

<div aria-busy="true" aria-label="Loading loan details" class="dashboard-stack" role="status">
	{#if variant === 'page'}
		<DetailHeaderSkeleton />
	{/if}

	<div class="space-y-4">
		<section class="hero-orange p-5 lg:p-6" aria-hidden="true">
			<div class="relative z-10 space-y-4">
				<div class="space-y-2">
					<div class="flex items-start justify-between gap-3">
						<Skeleton class="h-3.5 w-24 bg-white/25" />
						<Skeleton class="h-6 w-16 rounded-full bg-white/90" />
					</div>
					<Skeleton class="h-9 w-48 max-w-full bg-white/30 lg:h-10" />
				</div>
				<div class="space-y-2">
					<Skeleton class="h-2 w-full rounded-full bg-white/25" />
					<Skeleton class="h-3 w-28 bg-white/25" />
				</div>
				<div class="grid grid-cols-2 gap-2.5 lg:gap-3">
					<div class="hero-glass space-y-2 px-3.5 py-3">
						<Skeleton class="h-3 w-20 bg-white/25" />
						<Skeleton class="h-4 w-28 bg-white/30" />
					</div>
					<div class="hero-glass space-y-2 px-3.5 py-3">
						<Skeleton class="h-3 w-24 bg-white/25" />
						<Skeleton class="h-4 w-24 bg-white/30" />
					</div>
				</div>
				<Skeleton class="h-11 w-full rounded-2xl bg-white/90 sm:w-40" />
			</div>
		</section>

		<Card.Root>
			<Card.Header>
				<Skeleton class="h-5 w-20" />
			</Card.Header>
			<Card.Content>
				<div class="grid min-w-0 grid-cols-2 gap-3 lg:grid-cols-4">
					{#each Array.from({ length: 6 }) as _, index (index)}
						<SkeletonMetricCell
							labelWidth={index % 2 === 0 ? 'w-24' : 'w-16'}
							valueWidth={index === 4 ? 'w-12' : 'w-28'}
						/>
					{/each}
				</div>
			</Card.Content>
		</Card.Root>
	</div>

	<Card.Root>
		<Card.Header>
			<Skeleton class="h-5 w-32" />
		</Card.Header>
		<Card.Content class="space-y-3">
			<div class="grid gap-3 sm:grid-cols-2">
				{#each Array.from({ length: 8 }) as _, index (index)}
					<div class="space-y-1">
						<Skeleton class="h-3 w-20" />
						<Skeleton class={index === 7 ? 'h-4 w-4/5' : 'h-4 w-3/5'} />
					</div>
				{/each}
			</div>
			<div class="space-y-1">
				<Skeleton class="h-3 w-14" />
				<Skeleton class="h-4 w-full max-w-2xl" />
			</div>
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header>
			<Skeleton class="h-5 w-24" />
		</Card.Header>
		<Card.Content class="space-y-3">
			{#each Array.from({ length: 2 }) as _, index (index)}
				<div class="overflow-hidden rounded-lg border border-border/80">
					<div
						class="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/50 px-3 py-2.5"
					>
						<div class="min-w-0 space-y-1.5">
							<Skeleton class="h-4 w-32 max-w-full" />
							<Skeleton class="h-3 w-40 max-w-full" />
						</div>
						<Skeleton class="h-5 w-16 shrink-0 rounded-full" />
					</div>
					<div class="space-y-3 bg-muted/20 p-3">
						<div
							class="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-3 py-2.5"
						>
							<Skeleton class="h-4 w-24" />
							<Skeleton class="h-4 w-16" />
						</div>
						<div
							class="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-card px-3 py-2.5"
						>
							<Skeleton class="h-4 w-20" />
							<Skeleton class="h-4 w-16" />
						</div>
					</div>
				</div>
			{/each}
		</Card.Content>
	</Card.Root>

	<Card.Root>
		<Card.Header class="flex flex-row items-center justify-between space-y-0">
			<Skeleton class="h-5 w-24" />
			<Skeleton class="h-9 w-28 rounded-xl" />
		</Card.Header>
		<Card.Content class="space-y-3">
			{#each Array.from({ length: 2 }) as _, index (index)}
				<div class="flex items-center justify-between gap-2 rounded-lg border border-border p-3">
					<Skeleton class="h-4 w-40 max-w-full" />
					<Skeleton class="h-8 w-8 rounded-lg" />
				</div>
			{/each}
		</Card.Content>
	</Card.Root>
</div>
