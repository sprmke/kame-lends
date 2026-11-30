<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Skeleton } from '$lib/components/ui/skeleton';
	import { cn } from '$lib/utils';

	export type ListCardSkeletonVariant =
		| 'person'
		| 'investor'
		| 'debt'
		| 'transaction'
		| 'loan'
		| 'group';

	interface Props {
		variant?: ListCardSkeletonVariant;
		class?: string;
	}

	let { variant = 'person', class: className }: Props = $props();
</script>

{#snippet metricCell()}
	<div class="dashboard-metric-cell p-2">
		<Skeleton class="mb-1 h-2.5 w-12 max-w-[60%]" />
		<Skeleton class="h-3.5 w-4/5 max-w-full" />
	</div>
{/snippet}

{#snippet badge()}
	<Skeleton class="h-5 w-14 shrink-0 rounded-full" />
{/snippet}

{#snippet partyHeader()}
	<div class="flex min-w-0 items-center gap-3 pr-11">
		<Skeleton class="icon-tile shrink-0" />
		<div class="min-w-0 flex-1 space-y-1.5">
			<Skeleton class="h-4 w-2/5 max-w-[10rem]" />
			<Skeleton class="h-3.5 w-3/5 max-w-[12rem]" />
		</div>
	</div>
{/snippet}

{#snippet statStrip(cols = 2)}
	<div
		class="grid divide-x divide-border rounded-2xl bg-muted/70 py-2.5"
		style="grid-template-columns: repeat({cols}, minmax(0, 1fr));"
	>
		{#each Array.from({ length: cols }) as _, index (index)}
			<div class="min-w-0 space-y-1.5 px-2.5 sm:px-3">
				<Skeleton class="h-2.5 w-12" />
				<Skeleton class="h-3.5 w-16" />
			</div>
		{/each}
	</div>
{/snippet}

<Card.Root class={cn('relative flex h-full flex-col gap-3 overflow-hidden', className)}>
	{#if variant === 'person' || variant === 'investor'}
		<Card.Header class="relative px-4 pt-4 pb-0">
			<Skeleton class="absolute top-3 right-2 h-11 w-11 rounded-full" />
			{@render partyHeader()}
		</Card.Header>
		<Card.Content class="flex-1 space-y-3 px-4 pt-0 pb-4">
			{@render statStrip(2)}
		</Card.Content>
	{:else if variant === 'loan'}
		<Card.Header class="relative px-4 pt-4 pb-0">
			<Skeleton class="absolute top-3 right-2 h-11 w-11 rounded-full" />
			<div class="flex min-w-0 items-center gap-3 pr-10">
				<Skeleton class="icon-tile shrink-0" />
				<div class="min-w-0 flex-1 space-y-1.5">
					<Skeleton class="h-4 w-2/5 max-w-[11rem]" />
					<Skeleton class="h-3.5 w-1/2 max-w-[9rem]" />
				</div>
			</div>
			<div class="mt-3 flex flex-wrap items-center gap-1.5">
				{@render badge()}
				{@render badge()}
			</div>
		</Card.Header>
		<Card.Content class="flex flex-1 flex-col gap-3 px-4 pt-3 pb-4">
			<div class="flex items-end justify-between gap-3">
				<div class="min-w-0 space-y-1.5">
					<Skeleton class="h-2.5 w-16" />
					<Skeleton class="h-5 w-28 max-w-full" />
				</div>
				<div class="min-w-0 space-y-1.5 text-right">
					<Skeleton class="ml-auto h-2.5 w-14" />
					<Skeleton class="ml-auto h-4 w-20" />
				</div>
			</div>
			<div class="mt-auto flex items-center gap-1.5 border-t border-border pt-3">
				<Skeleton class="size-4 shrink-0 rounded-sm" />
				<Skeleton class="h-3.5 w-24" />
			</div>
		</Card.Content>
	{:else if variant === 'group'}
		<Card.Header class="gap-0 pb-3">
			<div class="flex items-center gap-3">
				<Skeleton class="size-11 shrink-0 rounded-xl" />
				<div class="min-w-0 flex-1 space-y-1.5">
					<Skeleton class="h-4 w-2/5 max-w-[10rem]" />
					<Skeleton class="h-3.5 w-3/5 max-w-[12rem]" />
				</div>
				{@render badge()}
			</div>
		</Card.Header>
		<Card.Content class="space-y-3">
			{@render statStrip(3)}
			<div class="flex items-center justify-between gap-2">
				<div class="flex items-center -space-x-2">
					<Skeleton class="size-6 rounded-full ring-2 ring-card" />
					<Skeleton class="size-6 rounded-full ring-2 ring-card" />
					<Skeleton class="size-6 rounded-full ring-2 ring-card" />
				</div>
				<div class="flex items-center gap-2.5">
					<Skeleton class="size-4 rounded-sm" />
					<Skeleton class="size-4 rounded-sm" />
				</div>
			</div>
		</Card.Content>
	{:else if variant === 'transaction'}
		<Card.Header class="relative px-4 pt-4 pb-1">
			<div class="flex items-start justify-between gap-2 pr-0">
				<Skeleton class="mb-2 h-4 w-1/2 max-w-[12rem]" />
				<div class="flex shrink-0 gap-1">
					{@render badge()}
					{@render badge()}
				</div>
			</div>
		</Card.Header>
		<Card.Content class="flex-1 space-y-3 px-4 pt-0 pb-3">
			<div class="grid grid-cols-3 gap-2">
				{#each Array.from({ length: 3 }) as _, index (index)}
					<div class="rounded-lg bg-muted/50 p-2">
						<Skeleton class="mb-1 h-2.5 w-10" />
						<Skeleton class="h-3.5 w-4/5" />
					</div>
				{/each}
			</div>
		</Card.Content>
	{:else}
		<!-- debt -->
		<Card.Header class="relative px-4 pt-4 pb-0">
			<Skeleton class="absolute top-3 right-2 h-11 w-11 rounded-full" />
			<div class="flex items-start justify-between gap-2 pr-11">
				<Skeleton class="mb-2 h-4 w-1/2 max-w-[12rem]" />
				{@render badge()}
			</div>
		</Card.Header>
		<Card.Content class="flex-1 space-y-2 px-4 pt-0 pb-4">
			<div class="grid grid-cols-2 gap-1.5">
				{@render metricCell()}
				{@render metricCell()}
				{@render metricCell()}
				{@render metricCell()}
			</div>
			<Skeleton class="h-3 w-2/5" />
		</Card.Content>
	{/if}
</Card.Root>
