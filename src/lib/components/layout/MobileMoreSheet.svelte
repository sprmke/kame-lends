<script lang="ts">
	import * as Sheet from '$lib/components/ui/sheet';
	import * as Avatar from '$lib/components/ui/avatar';
	import PriceVisibilityToggle from '$lib/components/common/PriceVisibilityToggle.svelte';
	import ThemeToggle from '$lib/components/theme/ThemeToggle.svelte';
	import { isNavActive, type AppNavGroup } from '$lib/nav/app-nav';
	import { cn } from '$lib/utils';
	import SignOutForm from '$lib/components/common/SignOutForm.svelte';
	import InstallAppNavButton from '$lib/components/pwa/InstallAppNavButton.svelte';
	import { ChevronRight, LogOut } from 'lucide-svelte';

	interface UserInfo {
		name?: string | null;
		email?: string | null;
		image?: string | null;
	}

	interface Props {
		open: boolean;
		onOpenChange: (open: boolean) => void;
		pathname: string;
		moreNavGroups: AppNavGroup[];
		user: UserInfo;
		onNavNavigate?: (href: string) => void;
	}

	let { open, onOpenChange, pathname, moreNavGroups, user, onNavNavigate }: Props = $props();

	const moreNavItems = $derived(moreNavGroups.flatMap((group) => group.items));

	const userInitials = $derived(
		user.name
			? user.name
					.split(' ')
					.map((n) => n[0])
					.join('')
					.toUpperCase()
			: (user.email?.[0]?.toUpperCase() ?? 'U')
	);
</script>

<Sheet.Root {open} {onOpenChange}>
	<Sheet.Content
		side="bottom"
		showCloseButton={false}
		class="gap-0 overflow-hidden bg-background p-0 pb-0!"
	>
		<Sheet.Header class="sr-only">
			<Sheet.Title>Account</Sheet.Title>
		</Sheet.Header>

		<div
			class="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 pt-1 pb-[max(1rem,var(--safe-area-bottom))] [-webkit-overflow-scrolling:touch]"
		>
			<div class="surface-card flex items-center gap-3 px-4 py-3.5">
				<Avatar.Root class="size-12 shrink-0">
					<Avatar.Image src={user.image ?? undefined} alt={user.name ?? 'User'} />
					<Avatar.Fallback class="bg-primary-tint text-sm font-bold text-primary-strong">
						{userInitials}
					</Avatar.Fallback>
				</Avatar.Root>
				<div class="min-w-0 flex-1">
					<p class="truncate text-[15px] leading-tight font-bold">{user.name ?? 'User'}</p>
					{#if user.email}
						<p class="mt-1 truncate text-xs leading-tight text-muted-foreground">
							{user.email}
						</p>
					{/if}
				</div>
				<PriceVisibilityToggle
					class="size-11 shrink-0 rounded-2xl border-0 bg-muted shadow-none [&_svg]:size-4"
				/>
			</div>

			{#if moreNavItems.length > 0}
				<nav class="space-y-4" aria-label="Account">
					{#each moreNavGroups as group (group.id)}
						<div class="space-y-2">
							{#if group.label}
								<p class="section-label px-1">{group.label}</p>
							{/if}
							<div class="list-group">
								{#each group.items as item (item.id)}
									{@const active = isNavActive(pathname, item.href)}
									<a
										href={item.href}
										data-sveltekit-preload-data="off"
										data-sveltekit-noscroll
										aria-current={active ? 'page' : undefined}
										class={cn(
											'native-press list-row min-h-14 text-sm font-semibold',
											active ? 'text-primary-strong' : 'text-foreground active:bg-muted'
										)}
										onclick={() => {
											onNavNavigate?.(item.href);
											onOpenChange(false);
										}}
									>
										<span class={cn('icon-tile-sm', active && 'btn-gradient text-primary-foreground')}>
											<item.icon strokeWidth={1.9} />
										</span>
										<span class="min-w-0 flex-1 truncate">{item.title}</span>
										{#if item.badgeCount != null && item.badgeCount > 0}
											<span
												class="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-[10px] font-bold text-primary-foreground"
											>
												{item.badgeCount > 99 ? '99+' : item.badgeCount}
											</span>
										{/if}
										<ChevronRight class="size-4 shrink-0 text-muted-foreground" />
									</a>
								{/each}
							</div>
						</div>
					{/each}
				</nav>
			{/if}

			<InstallAppNavButton variant="sheet" onAction={() => onOpenChange(false)} />

			<ThemeToggle variant="segmented" class="w-full shadow-none" />

			<SignOutForm>
				<button
					type="submit"
					class="native-press surface-card flex min-h-12 w-full items-center justify-center gap-2 text-sm font-semibold text-destructive"
				>
					<LogOut class="size-4 shrink-0" strokeWidth={1.9} />
					Sign out
				</button>
			</SignOutForm>
		</div>
	</Sheet.Content>
</Sheet.Root>
