<script lang="ts">
	import { Skeleton } from '$lib/components/ui/skeleton';
</script>

<div class="surface-card overflow-hidden" aria-hidden="true">
	<div class="flex items-center gap-3.5 bg-primary-tint p-4 sm:p-5">
		<Skeleton class="size-14 shrink-0 rounded-full" />
		<div class="min-w-0 flex-1 space-y-2">
			<Skeleton class="h-3 w-16" />
			<Skeleton class="h-5 w-40 max-w-full" />
		</div>
		<div class="flex shrink-0 items-center gap-2">
			<Skeleton class="size-11 shrink-0 rounded-full" />
			<Skeleton class="size-11 shrink-0 rounded-full" />
		</div>
	</div>
	<div class="divide-y divide-border">
		{#each Array.from({ length: 3 }) as _, index (index)}
			<div class="flex items-start gap-3 px-4 py-3.5 sm:px-5">
				<Skeleton class="size-9 shrink-0 rounded-xl" />
				<div class="min-w-0 flex-1 space-y-2">
					<Skeleton class="h-3 w-16" />
					<Skeleton class="h-4 w-4/5 max-w-[14rem]" />
				</div>
			</div>
		{/each}
	</div>
</div>
