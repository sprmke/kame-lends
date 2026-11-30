<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Badge } from '$lib/components/ui/badge';
	import GroupAvatarStack from '$lib/components/groups/GroupAvatarStack.svelte';
	import { resolveGroupColor } from '$lib/groups/group-colors';
	import { groupDuePrefix } from '$lib/groups/due-label';
	import { formatPartyRoles } from '$lib/groups/party-role-labels';
	import type { PartyRole } from '$lib/group-membership-diff';
	import {
		formatCount,
		formatCurrencyCompact,
		formatDateShort,
		formatText
	} from '$lib/format';
	import type { GroupListCardData } from '$lib/components/groups/types';
	import { groupChannelStatusA11y } from '$lib/groups/channel-status';
	import StatStrip from '$lib/components/common/StatStrip.svelte';
	import { Calendar, FolderOpen, Send } from 'lucide-svelte';
	import { cn } from '$lib/utils';

	interface Props {
		group: GroupListCardData;
		onOpen: (group: GroupListCardData) => void;
		class?: string;
	}

	let { group, onOpen, class: className }: Props = $props();

	const palette = $derived(resolveGroupColor(group.color));

	const stats = $derived.by(() => {
		const principal = parseFloat(String(group.outstandingPrincipal));
		const items: { label: string; value: string; class?: string }[] = [
			{ label: 'Loans', value: formatCount(group.loanCount) },
			{
				label: 'Outstanding',
				value: !Number.isNaN(principal) && principal > 0 ? formatCurrencyCompact(principal) : '₱0'
			}
		];
		if (group.nextDueDate) {
			items.push({
				label: groupDuePrefix(group.nextDueDate),
				value: formatDateShort(group.nextDueDate),
				class: group.overdueCount > 0 ? 'text-destructive' : undefined
			});
		}
		return items;
	});

	const calendarA11y = $derived(
		groupChannelStatusA11y('calendar', group.calendarStatus)
	);
	const telegramA11y = $derived(
		groupChannelStatusA11y('telegram', group.telegramStatus)
	);

	const viewerChip = $derived.by(() => {
		if (group.isViewerOwner) return 'Owner';
		const roles = group.viewerRoles ?? [];
		if (roles.length === 0) return null;
		const withoutOwner = roles.filter((r) => r !== 'owner') as PartyRole[];
		if (withoutOwner.length === 0) return 'Shared';
		return `You: ${formatPartyRoles(withoutOwner)}`;
	});
</script>

<Card.Root
	class={cn(
		'cursor-pointer overflow-hidden transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-[var(--shadow-elevated-lg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
		className
	)}
	role="link"
	tabindex={0}
	onclick={() => onOpen(group)}
	onkeydown={(event) => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			onOpen(group);
		}
	}}
>
	<Card.Header class="gap-0 pb-3">
		<div class="flex items-center gap-3">
			<span
				class={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', palette.bg, palette.text)}
				aria-hidden="true"
			>
				<FolderOpen class="size-5" />
			</span>
			<div class="min-w-0 flex-1">
				<Card.Title class="truncate text-[15px]">{formatText(group.name)}</Card.Title>
				<p class="mt-0.5 line-clamp-1 text-[13px] text-muted-foreground">
					{group.description?.trim() ? formatText(group.description) : (viewerChip ?? 'Group')}
				</p>
			</div>
			{#if group.overdueCount > 0}
				<Badge variant="destructive" class="shrink-0 text-[11px]">
					{formatCount(group.overdueCount)} overdue
				</Badge>
			{/if}
		</div>
	</Card.Header>
	<Card.Content class="space-y-3 text-sm text-muted-foreground">
		<StatStrip items={stats} />
		<div class="flex items-center justify-between gap-2">
			<GroupAvatarStack initials={group.peopleInitials} size="sm" />
			<div class="flex items-center gap-2.5 text-muted-foreground">
				{#if viewerChip && group.description?.trim()}
					<Badge variant="secondary" class="text-[11px]">{viewerChip}</Badge>
				{/if}
				<span class="inline-flex items-center gap-1" title={calendarA11y}>
					<Calendar class="size-4 shrink-0" aria-hidden="true" />
					<span class="sr-only">{calendarA11y}</span>
				</span>
				<span class="inline-flex items-center gap-1" title={telegramA11y}>
					<Send class="size-4 shrink-0" aria-hidden="true" />
					<span class="sr-only">{telegramA11y}</span>
				</span>
			</div>
		</div>
	</Card.Content>
</Card.Root>
