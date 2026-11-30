<script lang="ts">
	import { Skeleton } from '$lib/components/ui/skeleton';
	import DetailHeaderSkeleton from './DetailHeaderSkeleton.svelte';
	import ContactInfoCardSkeleton from './ContactInfoCardSkeleton.svelte';

	interface Props {
		variant?: 'page' | 'modal';
	}

	let { variant = 'page' }: Props = $props();
</script>

<div
	aria-busy="true"
	aria-label="Loading witness details"
	class={variant === 'page' ? 'dashboard-form max-w-3xl' : 'dashboard-stack'}
	role="status"
>
	{#if variant === 'page'}
		<DetailHeaderSkeleton />
	{/if}

	<ContactInfoCardSkeleton />

	<div class="space-y-3">
		<Skeleton class="h-3 w-28" />
		<div class="list-group">
			{#each Array.from({ length: 2 }) as _, index (index)}
				<div class="list-row">
					<Skeleton class="icon-tile-sm shrink-0" />
					<div class="min-w-0 flex-1 space-y-1.5">
						<Skeleton class="h-4 w-44 max-w-full" />
						<div class="flex flex-wrap items-center gap-1.5">
							<Skeleton class="h-3 w-20" />
							<Skeleton class="h-5 w-14 rounded-full" />
							<Skeleton class="h-5 w-16 rounded-full" />
						</div>
					</div>
					<Skeleton class="size-4 shrink-0 rounded-sm" />
				</div>
			{/each}
		</div>
	</div>
</div>
