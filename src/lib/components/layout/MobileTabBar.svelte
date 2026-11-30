<script lang="ts">
	import { cn } from '$lib/utils';
	import * as Avatar from '$lib/components/ui/avatar';
	import type { AppNavItem } from '$lib/nav/app-nav';
	import { isNavActive } from '$lib/nav/app-nav';
	import { LayoutGrid } from 'lucide-svelte';

	interface Props {
		pathname: string;
		primaryTabs: AppNavItem[];
		/** Visual highlight when the More sheet is open or route is sheet-only. */
		moreActive?: boolean;
		/** Visual highlight on the profile control when on Settings. */
		settingsActive?: boolean;
		/** Sheet open state for aria-expanded only. */
		moreOpen?: boolean;
		userImage?: string | null;
		userInitials: string;
		onMoreClick: () => void;
		onTabNavigate?: (href: string) => void;
	}

	let {
		pathname,
		primaryTabs,
		moreActive = false,
		settingsActive = false,
		moreOpen = false,
		userImage = null,
		userInitials,
		onMoreClick,
		onTabNavigate
	}: Props = $props();

	const settingsHref = '/settings';

	function tabLabel(item: AppNavItem): string {
		return item.id === 'dashboard' ? 'Home' : item.title;
	}

	const tabClass = (active: boolean) =>
		cn(
			'native-press relative z-[1] flex min-h-12 items-center justify-center gap-2 rounded-full transition-[background-color,color,flex-grow,padding] duration-200',
			active
				? 'btn-gradient flex-[1.9] px-4 text-white shadow-[var(--shadow-primary)]'
				: 'min-w-0 flex-1 px-1 text-muted-foreground hover:text-foreground'
		);
</script>

<nav
	class="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-4 pb-[max(0.75rem,var(--safe-area-bottom))] lg:hidden"
	aria-label="Primary"
	style="padding-left: max(1rem, var(--safe-area-left)); padding-right: max(1rem, var(--safe-area-right));"
>
	<div
		class="mobile-floating-dock pointer-events-auto mx-auto flex w-full max-w-lg items-stretch gap-1 rounded-[1.75rem] bg-card p-1.5"
	>
		{#each primaryTabs as item (item.id)}
			{@const active = isNavActive(pathname, item.href) && !moreActive && !settingsActive}
			<a
				href={item.href}
				data-sveltekit-preload-data="off"
				data-sveltekit-noscroll
				aria-current={active ? 'page' : undefined}
				aria-label={tabLabel(item)}
				class={tabClass(active)}
				onclick={() => onTabNavigate?.(item.href)}
			>
				<item.icon class="size-[21px] shrink-0" strokeWidth={active ? 2.25 : 1.9} />
				{#if active}
					<span class="truncate text-[13px] leading-none font-semibold">{tabLabel(item)}</span>
				{/if}
			</a>
		{/each}
		<button
			type="button"
			class={tabClass(moreActive)}
			aria-label="More"
			aria-haspopup="dialog"
			aria-expanded={moreOpen}
			onclick={onMoreClick}
		>
			<LayoutGrid class="size-[21px] shrink-0" strokeWidth={moreActive ? 2.25 : 1.9} />
			{#if moreActive}
				<span class="truncate text-[13px] leading-none font-semibold">More</span>
			{/if}
		</button>
		<a
			href={settingsHref}
			data-sveltekit-preload-data="off"
			data-sveltekit-noscroll
			aria-current={settingsActive ? 'page' : undefined}
			aria-label="Settings"
			class={cn(
				'native-press relative z-[1] flex min-h-12 w-12 shrink-0 items-center justify-center rounded-full transition-colors duration-150',
				settingsActive ? 'text-foreground' : 'text-muted-foreground'
			)}
			onclick={() => onTabNavigate?.(settingsHref)}
		>
			<span
				class={cn(
					'flex size-8 items-center justify-center rounded-full transition-[box-shadow] duration-150',
					settingsActive && 'ring-2 ring-primary ring-offset-2 ring-offset-card'
				)}
			>
				<Avatar.Root class="size-8 after:hidden">
					<Avatar.Image src={userImage ?? undefined} alt="" />
					<Avatar.Fallback class="bg-primary-tint text-[11px] font-bold text-primary-strong">
						{userInitials}
					</Avatar.Fallback>
				</Avatar.Root>
			</span>
		</a>
	</div>
</nav>
