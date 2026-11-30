<script lang="ts">
	import ContactInfoCard from '$lib/components/common/ContactInfoCard.svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { formatDateVeryShort, formatText } from '$lib/format';
	import { getLoanStatusBadge, getLoanTypeBadge } from '$lib/badge-config';
	import { uniqueWitnessedLoans } from '$lib/witness-loans';
	import { cn } from '$lib/utils';
	import { ChevronRight, FileSignature } from 'lucide-svelte';
	import type { WitnessWithLoans } from '$lib/types';

	interface Props {
		witness: WitnessWithLoans;
		showHeader?: boolean;
	}

	let { witness, showHeader = true }: Props = $props();

	const witnessedLoans = $derived(uniqueWitnessedLoans(witness.signingInvitations));

	function formatPartyRole(role: string) {
		return role.replace(/_/g, ' ');
	}
</script>

<div class="dashboard-stack">
	{#if showHeader}
		<div class="space-y-1">
			<h2 class="text-base font-medium tracking-tight">{formatText(witness.name)}</h2>
		</div>
	{/if}

	<ContactInfoCard
		name={witness.name}
		email={witness.email}
		contactNumber={witness.contactNumber}
		address={witness.address}
	/>

	<div class="space-y-3">
		<h3 class="section-label">Witnessed Loans ({witnessedLoans.length})</h3>
		{#if witnessedLoans.length === 0}
			<div class="surface-card flex flex-col items-center gap-3 px-4 py-8 text-center">
				<span class="icon-tile" aria-hidden="true"><FileSignature /></span>
				<p class="text-sm text-muted-foreground">No witnessed loans yet</p>
			</div>
		{:else}
			<div class="list-group">
				{#each witnessedLoans as invitation (invitation.id)}
					{@const loan = invitation.loan}
					<a href="/loans/{loan.id}" class="list-row">
						<span class="icon-tile-sm" aria-hidden="true"><FileSignature /></span>
						<div class="min-w-0 flex-1 space-y-1">
							<p class="truncate text-[15px] font-semibold">{formatText(loan.loanName)}</p>
							<p class="text-xs text-muted-foreground capitalize">
								Due {formatDateVeryShort(loan.dueDate)} · {formatPartyRole(invitation.partyRole)}
								{#if invitation.signedAt}
									· Signed {formatDateVeryShort(invitation.signedAt)}
								{/if}
							</p>
							<div class="flex flex-wrap items-center gap-1.5">
								<Badge
									variant={getLoanTypeBadge(loan.type).variant}
									class={cn('text-[10px]', getLoanTypeBadge(loan.type).className)}
								>
									{loan.type}
								</Badge>
								<Badge
									variant={getLoanStatusBadge(loan.status).variant}
									class={cn('text-[10px]', getLoanStatusBadge(loan.status).className)}
								>
									{loan.status}
								</Badge>
							</div>
						</div>
						<ChevronRight class="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
					</a>
				{/each}
			</div>
		{/if}
	</div>
</div>
