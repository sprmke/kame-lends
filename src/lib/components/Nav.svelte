<script lang="ts">
	import type { Snippet } from 'svelte';
	import { navigating, page } from '$app/state';
	import { cn } from '$lib/utils';
	import BrandIcon from '$lib/components/BrandIcon.svelte';
	import Logo from '$lib/components/Logo.svelte';
	import ThemeToggle from '$lib/components/theme/ThemeToggle.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as DropdownMenu from '$lib/components/ui/dropdown-menu';
	import * as Avatar from '$lib/components/ui/avatar';
	import MobileTabBar from '$lib/components/layout/MobileTabBar.svelte';
	import MobileTopBar from '$lib/components/layout/MobileTopBar.svelte';
	import MobileHeroActions from '$lib/components/layout/MobileHeroActions.svelte';
	import MobileMoreSheet from '$lib/components/layout/MobileMoreSheet.svelte';
	import SignOutForm from '$lib/components/common/SignOutForm.svelte';
	import InstallAppNavButton from '$lib/components/pwa/InstallAppNavButton.svelte';
	import {
		buildAppNav,
		DEFAULT_NAV_CAPABILITIES,
		isNavActive,
		resolveMobileDockHighlight,
		resolveMobileDockPathname,
		type NavCapabilities
	} from '$lib/nav/app-nav';
	import { useAiStatus } from '$lib/ai-status.svelte';
	import { ChevronLeft, ChevronRight, LogOut } from 'lucide-svelte';
	import { mobileDockSlot } from '$lib/stores/mobile-dock-slot.svelte';

	interface UserInfo {
		name?: string | null;
		email?: string | null;
		image?: string | null;
	}

	interface Props {
		user?: UserInfo | null;
		navCapabilities?: NavCapabilities | null;
		reviewBadgeCount?: number;
		children: Snippet;
	}

	let {
		user = null,
		navCapabilities = null,
		reviewBadgeCount = 0,
		children
	}: Props = $props();

	let isCollapsed = $state(false);
	let moreOpen = $state(false);
	let pendingDockHref = $state<string | null>(null);

	const caps = $derived(navCapabilities ?? DEFAULT_NAV_CAPABILITIES);
	const ai = $derived(user ? useAiStatus() : null);
	const nav = $derived.by(() => {
		const built = buildAppNav(caps, reviewBadgeCount);
		if (ai?.assistantChat) return built;
		const keep = (item: { id: string }) => item.id !== 'assistant';
		return {
			primaryTabs: built.primaryTabs,
			sidebarItems: built.sidebarItems.filter(keep),
			moreNavItems: built.moreNavItems.filter(keep),
			sidebarGroups: built.sidebarGroups
				.map((group) => ({ ...group, items: group.items.filter(keep) }))
				.filter((group) => group.items.length > 0)
		};
	});

	const pathname = $derived(page.url.pathname);
	const dockPathname = $derived(
		resolveMobileDockPathname(pathname, navigating.to?.url.pathname, pendingDockHref)
	);
	const isLandingPage = $derived(!user && pathname === '/');
	const isSignInPage = $derived(!user && pathname === '/signin');
	const isSignPage = $derived(pathname.startsWith('/sign/'));
	const isPublicChromeless = $derived(isLandingPage || isSignInPage || isSignPage);

	const { moreActive, settingsActive } = $derived(
		resolveMobileDockHighlight(dockPathname, nav.primaryTabs, nav.moreNavItems, moreOpen)
	);

	function handleDockNavigate(href: string) {
		pendingDockHref = href;
		moreOpen = false;
	}

	$effect(() => {
		void pathname;
		pendingDockHref = null;
		moreOpen = false;
	});

	const userInitials = $derived(
		user?.name
			? user.name
					.split(' ')
					.map((n) => n[0])
					.join('')
					.toUpperCase()
			: (user?.email?.[0]?.toUpperCase() ?? 'U')
	);
</script>

{#if user && !isPublicChromeless}
	<MobileTopBar>
		{#snippet actions()}
			<MobileHeroActions />
		{/snippet}
	</MobileTopBar>

	{#if !mobileDockSlot.claimed}
		<MobileTabBar
			pathname={dockPathname}
			primaryTabs={nav.primaryTabs}
			{moreActive}
			{settingsActive}
			{moreOpen}
			userImage={user.image}
			{userInitials}
			onMoreClick={() => (moreOpen = true)}
			onTabNavigate={handleDockNavigate}
		/>
	{/if}

	<MobileMoreSheet
		open={moreOpen}
		onOpenChange={(open) => (moreOpen = open)}
		pathname={dockPathname}
		moreNavGroups={nav.sidebarGroups}
		{user}
		onNavNavigate={handleDockNavigate}
	/>

	<aside
		class={cn(
			'fixed top-4 left-4 z-40 hidden h-[calc(100vh-2rem)] flex-col rounded-[1.75rem] border border-black/[0.035] bg-card shadow-[var(--shadow-card)] transition-[width] duration-300 lg:flex dark:border-white/[0.06]',
			isCollapsed ? 'w-[5.5rem]' : 'w-[17rem]'
		)}
	>
		<div
			class={cn(
				'flex h-[4.5rem] shrink-0 items-center',
				isCollapsed ? 'justify-center px-2' : 'justify-between px-4'
			)}
		>
			{#if !isCollapsed}
				<Logo
					size="md"
					showIcon={true}
					gradient={true}
					animated={true}
					href="/dashboard"
				/>
			{:else}
				<a href="/dashboard" class="flex w-full justify-center" title="Dashboard">
					<BrandIcon size="lg" />
				</a>
			{/if}
			<button
				type="button"
				class={cn(
					'flex h-8 w-8 items-center justify-center rounded-xl bg-muted text-muted-foreground transition-colors duration-200 hover:bg-accent hover:text-foreground',
					isCollapsed &&
						'absolute top-6 -right-3.5 border border-border bg-card shadow-[var(--shadow-card)]'
				)}
				aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
				onclick={() => (isCollapsed = !isCollapsed)}
			>
				{#if isCollapsed}<ChevronRight class="h-3.5 w-3.5" />{:else}<ChevronLeft
						class="h-3.5 w-3.5"
					/>{/if}
			</button>
		</div>
		<nav class={cn('flex-1 overflow-y-auto', isCollapsed ? 'px-2.5 py-2' : 'px-4 py-2')}>
			{#each nav.sidebarGroups as group, groupIndex (group.id)}
				{#if groupIndex > 0}
					<div
						class={cn(isCollapsed ? 'mx-2 my-3 border-t border-border' : 'my-4')}
						role="separator"
					></div>
				{/if}
				{#if group.label && !isCollapsed}
					<p class="section-label mb-2 px-3">
						{group.label}
					</p>
				{/if}
				<div class="space-y-1">
					{#each group.items as item (item.id)}
						<a
							href={item.href}
							data-sveltekit-preload-data="tap"
							data-sveltekit-preload-code="hover"
							title={isCollapsed ? item.title : undefined}
							class={cn(
								'group relative flex items-center rounded-2xl py-2 text-sm font-medium transition-[background-color,color,box-shadow] duration-200',
								item.badgeCount ? 'relative' : '',
								isNavActive(pathname, item.href)
									? 'nav-item-active font-semibold'
									: 'text-muted-foreground hover:bg-muted hover:text-foreground',
								isCollapsed ? 'justify-center px-2' : 'gap-3 px-2'
							)}
						>
							<div
								class={cn(
									'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors duration-200',
									isNavActive(pathname, item.href)
										? 'nav-item-active-icon'
										: 'bg-muted group-hover:bg-primary-tint group-hover:text-primary-strong'
								)}
							>
								<item.icon class="h-[18px] w-[18px]" />
							</div>
							{#if !isCollapsed}
								<span class="truncate font-medium">{item.title}</span>
								{#if item.badgeCount != null && item.badgeCount > 0}
									<span
										class="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground"
										aria-label="{item.badgeCount} pending"
									>
										{item.badgeCount > 99 ? '99+' : item.badgeCount}
									</span>
								{/if}
							{:else if item.badgeCount != null && item.badgeCount > 0}
								<span
									class="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-0.5 text-[9px] font-bold text-primary-foreground"
									aria-hidden="true"
								>
									{item.badgeCount > 9 ? '9+' : item.badgeCount}
								</span>
							{/if}
						</a>
					{/each}
				</div>
			{/each}
		</nav>
		<div class={cn('p-3', !isCollapsed && 'p-4')}>
			<InstallAppNavButton collapsed={isCollapsed} class="mb-3" />
			<div class={cn('mb-3', isCollapsed && 'flex justify-center')}>
				<ThemeToggle variant={isCollapsed ? 'icon' : 'segmented'} class={isCollapsed ? undefined : 'w-full'} />
			</div>
			<DropdownMenu.Root>
				<DropdownMenu.Trigger
					class={cn(
						'flex w-full items-center rounded-2xl py-2 text-sm font-medium transition-colors duration-200 hover:bg-accent',
						isCollapsed ? 'justify-center px-2' : 'gap-3 bg-muted px-2.5 py-2.5'
					)}
				>
					<Avatar.Root class="h-10 w-10 ring-2 ring-card">
						<Avatar.Image src={user.image ?? undefined} alt={user.name ?? 'User'} />
						<Avatar.Fallback class="bg-primary-tint text-sm font-bold text-primary-strong">
							{userInitials}
						</Avatar.Fallback>
					</Avatar.Root>
					{#if !isCollapsed}
						<div class="min-w-0 flex-1 overflow-hidden text-left">
							<p class="truncate text-sm font-bold">{user.name ?? 'User'}</p>
							<p class="truncate text-xs text-muted-foreground">{user.email}</p>
						</div>
					{/if}
				</DropdownMenu.Trigger>
				<DropdownMenu.Content align="end">
					<DropdownMenu.Label class="font-semibold">My Account</DropdownMenu.Label>
					<DropdownMenu.Separator />
					<DropdownMenu.Item>
						<SignOutForm>
							<button type="submit" class="flex w-full items-center gap-2.5 text-destructive">
								<LogOut class="h-4 w-4" />
								Sign out
							</button>
						</SignOutForm>
					</DropdownMenu.Item>
				</DropdownMenu.Content>
			</DropdownMenu.Root>
		</div>
	</aside>
{:else if !isPublicChromeless}
	<header
		class="fixed top-0 right-0 left-0 z-50 h-12 border-b border-border/80 bg-card pt-safe lg:h-14"
	>
		<div
			class="flex h-12 items-center justify-between px-3 lg:mx-auto lg:h-14 lg:max-w-7xl lg:px-6"
		>
			<Logo size="md" showIcon={true} compactIcon={true} />
			<div class="flex items-center gap-2">
				<ThemeToggle />
				<Button href="/signin" size="sm" class="touch-target lg:h-8">Login</Button>
			</div>
		</div>
	</header>
{/if}

<div
	class={cn(
		'min-h-screen min-w-0 transition-[margin,padding] duration-300',
		user && !isPublicChromeless && 'app-shell',
		isPublicChromeless
			? 'pt-0'
			: user
				? 'pt-mobile-top pb-mobile-tab lg:pt-5 lg:pb-5'
				: 'pt-14 lg:pt-16',
		user && !isCollapsed ? 'lg:ml-[19rem]' : user && isCollapsed ? 'lg:ml-[7.5rem]' : 'lg:ml-0',
		user && !isPublicChromeless && 'lg:pr-4'
	)}
>
	{@render children()}
</div>
