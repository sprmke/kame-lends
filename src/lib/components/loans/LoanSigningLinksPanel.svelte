<script lang="ts">
	import * as Card from '$lib/components/ui/card';
	import { Button } from '$lib/components/ui/button';
	import { Badge } from '$lib/components/ui/badge';
	import { toast } from '$lib/toast';
	import { CheckCircle2, Clock, Link2, Share2 } from 'lucide-svelte';
	import { buildAuthenticatedSigningUrl } from '$lib/loan-signing';
	import { getSigningPartyRoleLabel } from '$lib/loan-signing-consent';
	import type { SigningInvitationSummary } from '$lib/loan-signing';
	import { formatDate } from '$lib/format';

	interface Props {
		invitations: SigningInvitationSummary[];
		loanId: number;
		viewerInvitationId?: number | null;
		variant?: 'card' | 'plain';
	}

	let { invitations, loanId, viewerInvitationId = null, variant = 'card' }: Props = $props();

	const signedCount = $derived(invitations.filter((item) => item.signedAt).length);

	async function shareSigningLink() {
		const url = buildAuthenticatedSigningUrl(loanId, window.location.origin);
		const { shareOrCopy } = await import('$lib/pwa/share');
		const result = await shareOrCopy({
			title: 'Contract signing link',
			url
		});
		if (result === 'shared') toast.success('Link shared');
		else if (result === 'copied') toast.success('Signing link copied');
		else if (result === 'failed') toast.error('Could not share link');
	}
</script>

{#snippet invitationList(listClass: string)}
	<ul class={listClass}>
		{#each invitations as invitation (invitation.id)}
			{@const isSigned = Boolean(invitation.signedAt)}
			{@const isViewerSlot = viewerInvitationId === invitation.id}
			{@const roleLabel = getSigningPartyRoleLabel(invitation.partyRole)}
			{@const showRoleSubtitle = roleLabel !== invitation.partyName}
			<li
				class="flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-4"
			>
				<div class="min-w-0 flex-1">
					<p class="truncate font-medium">{invitation.partyName}</p>
					{#if showRoleSubtitle}
						<p class="truncate text-xs text-muted-foreground">
							{roleLabel}{invitation.partyEmail ? ` · ${invitation.partyEmail}` : ''}
						</p>
					{:else if invitation.partyEmail}
						<p class="truncate text-xs text-muted-foreground">{invitation.partyEmail}</p>
					{/if}
				</div>

				<div class="flex shrink-0 items-center gap-2 self-end sm:self-auto">
					{#if isSigned}
						<Badge class="border-chart-2/25 bg-chart-2/12 text-chart-2 hover:bg-chart-2/12">
							<CheckCircle2 class="mr-1 h-3 w-3" />
							Signed {formatDate(invitation.signedAt!)}
						</Badge>
					{:else}
						<Badge variant="outline" class="hidden sm:inline-flex">
							<Clock class="mr-1 h-3 w-3" />
							Pending
						</Badge>
						{#if isViewerSlot}
							<Button href="/loans/{loanId}/sign" size="sm">
								Open
							</Button>
						{/if}
					{/if}
				</div>
			</li>
		{/each}
	</ul>
{/snippet}

{#if invitations.length > 0}
	{#if variant === 'card'}
		<Card.Root>
			<Card.Header class="pb-3">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<Card.Title class="flex items-center gap-2 text-base">
						<Link2 class="h-4 w-4 text-primary-strong" />
						Contract signing
					</Card.Title>
					<div class="flex flex-wrap items-center gap-2">
						<Button
							type="button"
							variant="outline"
							size="sm"
							class="touch-target"
							onclick={() => void shareSigningLink()}
						>
							<Share2 class="mr-1 h-3.5 w-3.5" />
							Share link
						</Button>
						<Badge variant="secondary">{signedCount} of {invitations.length} signed</Badge>
					</div>
				</div>
			</Card.Header>
			<Card.Content class="pt-0">
				{@render invitationList('divide-y divide-border rounded-lg border border-border')}
			</Card.Content>
		</Card.Root>
	{:else}
		{@render invitationList('divide-y divide-border rounded-xl border border-border bg-card')}
	{/if}
{/if}
