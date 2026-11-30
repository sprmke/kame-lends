<script lang="ts">
	import type { Snippet } from 'svelte';
	import { cn } from '$lib/utils';
	import BrandIcon from '$lib/components/BrandIcon.svelte';
	import { APP_NAME } from '$lib/brand';

	interface Props {
		actions?: Snippet;
		class?: string;
	}

	let { actions, class: className = '' }: Props = $props();

	const [brandPrimary, brandAccent] = APP_NAME.split(' ');
</script>

<header
	class={cn('mobile-brand-hero fixed inset-x-0 top-0 z-40 pt-safe lg:hidden', className)}
	style="padding-left: var(--safe-area-left); padding-right: var(--safe-area-right);"
>
	<div class="flex h-[var(--mobile-top-bar-height)] items-center gap-2 px-4">
		<a
			href="/dashboard"
			class="native-press flex min-w-0 flex-1 items-center gap-2.5"
			aria-label={APP_NAME}
		>
			<BrandIcon size="md" />
			<span class="min-w-0 truncate text-[17px] font-extrabold tracking-tight text-foreground">
				{brandPrimary}{#if brandAccent}<span class="text-primary-strong">&nbsp;{brandAccent}</span>{/if}
			</span>
		</a>
		{#if actions}
			{@render actions()}
		{/if}
	</div>
</header>
