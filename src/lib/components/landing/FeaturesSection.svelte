<script lang="ts">
	import {
		BarChart3,
		Building2,
		Clock,
		FileText,
		Receipt,
		Shield,
		Users
	} from 'lucide-svelte';
	import ScrollReveal from './ScrollReveal.svelte';
	import { SHOW_TRANSACTIONS_UI } from '$lib/feature-flags';

	const features = $derived([
		{
			icon: FileText,
			title: 'Loan Management',
			description: 'Lot Title, OR/CR, and Agent loans with due dates, statuses, and full history.',
			accent: 'bg-primary/12 text-primary-strong'
		},
		{
			icon: Users,
			title: 'Investor Tracking',
			description: 'Capital deployed, expected returns, and participation across your portfolio.',
			accent: 'bg-chart-2/12 text-chart-2'
		},
		SHOW_TRANSACTIONS_UI
			? {
					icon: Receipt,
					title: 'Transaction Ledger',
					description: 'Every collection and disbursement logged with a complete audit trail.',
					accent: 'bg-chart-3/12 text-chart-3'
				}
			: {
					icon: Building2,
					title: 'Bank Loans',
					description: 'Track money you borrow: schedules, interest periods, and repayments.',
					accent: 'bg-chart-3/12 text-chart-3'
				},
		{
			icon: BarChart3,
			title: 'Analytics & Charts',
			description: 'Cashflow trends, loan type breakdowns, and weekly performance visuals.',
			accent: 'bg-chart-4/12 text-chart-4'
		},
		{
			icon: Clock,
			title: 'Due Date Alerts',
			description: 'Past due, maturing soon, and pending disbursements surfaced on your dashboard.',
			accent: 'bg-chart-5/12 text-chart-5'
		},
		{
			icon: Shield,
			title: 'Secure & Private',
			description: 'Your data stays yours. Sign in with Google and manage access with confidence.',
			accent: 'bg-primary/12 text-primary-strong'
		}
	]);
</script>

<section id="features" class="scroll-mt-24 py-24 sm:py-32">
	<div class="mx-auto max-w-7xl px-5 sm:px-8">
		<ScrollReveal class="mx-auto max-w-2xl text-center">
			<p class="section-eyebrow">Features</p>
			<h2 class="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-4xl lg:text-5xl">
				What you get
			</h2>
			<p class="mt-5 text-lg text-muted-foreground">
				Built for how lending teams track loans, payouts, and due dates.
			</p>
		</ScrollReveal>

		<div class="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
			{#each features as feature, i (feature.title)}
				<ScrollReveal delay={i * 80}>
					<div
						class="group h-full rounded-3xl border border-border/50 bg-card p-8 shadow-[var(--shadow-elevated)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[var(--shadow-elevated-lg)]"
					>
						<div
							class="icon-well-lg mb-6 {feature.accent} transition-transform duration-300 group-hover:scale-105"
						>
							<feature.icon class="h-7 w-7" />
						</div>
						<h3 class="text-xl font-bold">{feature.title}</h3>
						<p class="mt-3 text-sm leading-relaxed text-muted-foreground">{feature.description}</p>
					</div>
				</ScrollReveal>
			{/each}
		</div>
	</div>
</section>
