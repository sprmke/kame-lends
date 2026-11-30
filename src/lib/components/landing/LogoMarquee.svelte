<script lang="ts">
	import { SHOW_GROUPS_UI, SHOW_TRANSACTIONS_UI } from '$lib/feature-flags';

	const allItems = [
		'Loan Tracking',
		'Investor Management',
		'Transaction Ledger',
		'Due Date Alerts',
		'Analytics Dashboard',
		'Multi Loan Types',
		'Bank Loans',
		'Groups & Calendar',
		'Secure & Private'
	];

	const items = allItems.filter((item) => {
		if (!SHOW_TRANSACTIONS_UI && item === 'Transaction Ledger') return false;
		if (!SHOW_GROUPS_UI && item === 'Groups & Calendar') return false;
		return true;
	});
</script>

<section class="overflow-hidden border-y border-border/50 bg-muted/30 py-10" aria-label="Capabilities">
	<p
		class="mb-6 text-center text-xs font-semibold tracking-[0.2em] text-muted-foreground uppercase"
	>
		Everything your lending operation needs
	</p>
	<div class="relative">
		<div
			class="pointer-events-none absolute inset-y-0 left-0 z-10 w-12 bg-gradient-to-r from-muted/80 to-transparent sm:w-20"
			aria-hidden="true"
		></div>
		<div
			class="pointer-events-none absolute inset-y-0 right-0 z-10 w-12 bg-gradient-to-l from-muted/80 to-transparent sm:w-20"
			aria-hidden="true"
		></div>
		<div class="landing-marquee flex w-max whitespace-nowrap">
			{#each [0, 1] as copy (copy)}
				<span class="inline-flex items-center" aria-hidden={copy === 1 ? 'true' : undefined}>
					{#each items as item (copy + item)}
						<span
							class="mx-8 inline-flex items-center gap-3 text-sm font-semibold text-muted-foreground/80"
						>
							<span class="h-1.5 w-1.5 rounded-full bg-primary"></span>
							{item}
						</span>
					{/each}
				</span>
			{/each}
		</div>
	</div>
</section>
