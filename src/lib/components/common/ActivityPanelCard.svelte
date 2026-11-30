<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Card from '$lib/components/ui/card';
	import { cn } from '$lib/utils';
	import { formatCount } from '$lib/format';

	interface Props {
		title: string;
		description?: string;
		count?: number;
		// Lucide icon components (legacy constructor shape)
		icon?: any;
		accentClassName?: string;
		iconClassName?: string;
		viewAllHref?: string;
		viewAllLabel?: string;
		onViewAllClick?: () => void;
		children: Snippet;
		class?: string;
	}

	let {
		title,
		description,
		count = 0,
		icon: Icon,
		accentClassName,
		iconClassName,
		viewAllHref,
		viewAllLabel,
		onViewAllClick,
		children,
		class: className
	}: Props = $props();
</script>

<Card.Root class={cn('flex h-full flex-col overflow-hidden', className)}>
	<Card.Header class="space-y-0 pb-1">
		<div class="flex items-center justify-between gap-2">
			<div class="min-w-0">
				<div class="flex min-w-0 items-center gap-2">
					{#if Icon && !(viewAllHref && viewAllLabel)}
						<div class={cn('icon-well-sm', accentClassName)}>
							<Icon class={cn('h-4 w-4', iconClassName)} />
						</div>
					{/if}
					<Card.Title class="text-[15px] leading-snug font-bold">{title}</Card.Title>
					{#if count > 0}
						<button
							type="button"
							onclick={onViewAllClick}
							class={cn(
								'touch-hit rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground transition-colors',
								onViewAllClick && 'cursor-pointer hover:bg-primary-soft hover:text-primary-strong'
							)}
							title={`View all ${title.toLowerCase()}`}
						>
							{formatCount(count)}
						</button>
					{/if}
				</div>
				{#if description}
					<p class="mt-1 text-xs leading-snug text-muted-foreground">{description}</p>
				{/if}
			</div>
			{#if viewAllHref && viewAllLabel}
				<a
					href={viewAllHref}
					data-sveltekit-preload-data="tap"
					class="shrink-0 text-sm font-medium text-primary-strong hover:underline"
				>
					{viewAllLabel}
				</a>
			{:else if onViewAllClick && count > 0}
				<button
					type="button"
					onclick={onViewAllClick}
					class="touch-hit shrink-0 cursor-pointer text-[13px] font-semibold text-primary-strong hover:underline"
				>
					See all
				</button>
			{/if}
		</div>
	</Card.Header>
	<Card.Content class="min-w-0 flex-1">
		{@render children()}
	</Card.Content>
</Card.Root>
