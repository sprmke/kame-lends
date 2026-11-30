<script lang="ts">
	import { ArrowRight, Play, Sparkles } from 'lucide-svelte';
	import HeroFloatingAccents from './HeroFloatingAccents.svelte';
	import DashboardPreview from './mockups/DashboardPreview.svelte';
	import ScrollReveal from './ScrollReveal.svelte';
	import { APP_NAME } from '$lib/brand';
	import { SHOW_TRANSACTIONS_UI } from '$lib/feature-flags';
</script>

<section class="landing-hero relative px-3 pt-24 pb-12 sm:px-4 sm:pb-20 lg:pt-28 lg:pb-24">
	<div class="landing-hero-band relative mx-auto max-w-[88rem] overflow-hidden rounded-[2rem] px-5 py-12 sm:px-10 sm:py-16 lg:rounded-[2.5rem] lg:px-14 lg:py-20">
		<div class="grid items-center gap-12 lg:grid-cols-2 lg:gap-14">
			<div class="relative z-10 text-white">
				<ScrollReveal>
					<div
						class="mb-6 inline-flex items-center gap-2 rounded-full bg-white/18 px-4 py-2 text-sm font-semibold text-white ring-1 ring-white/30"
					>
						<Sparkles class="h-4 w-4" />
						Built for lending teams
					</div>
				</ScrollReveal>

				<ScrollReveal delay={100}>
					<h1
						class="font-display text-[2.5rem] leading-[1.05] font-extrabold tracking-tight sm:text-6xl lg:text-[4rem]"
					>
						Every loan.<br />Every payment.<br />On time.
					</h1>
				</ScrollReveal>

				<ScrollReveal delay={200}>
					<p class="mt-6 max-w-xl text-lg leading-relaxed text-white/90">
						{APP_NAME} keeps loans, investors, and
						{SHOW_TRANSACTIONS_UI ? 'transactions' : 'bank loans'} in one place. See what's due, what's
						collected, and what's next.
					</p>
					<ul class="mt-6 space-y-2.5 text-[15px] font-medium text-white">
						<li class="flex items-center gap-3"><span class="size-2 rounded-full bg-white"></span>Due dates and overdue alerts</li>
						<li class="flex items-center gap-3"><span class="size-2 rounded-full bg-white"></span>Investor splits and payouts</li>
						<li class="flex items-center gap-3"><span class="size-2 rounded-full bg-white"></span>Works on your phone</li>
					</ul>
				</ScrollReveal>

				<ScrollReveal delay={300}>
					<div class="mt-10 flex flex-col gap-3 sm:flex-row sm:items-center">
						<a
							href="/signin"
							class="group inline-flex h-14 items-center justify-center gap-2 rounded-full bg-white px-8 text-base font-bold text-primary-strong shadow-[0_14px_30px_-12px_rgb(120_40_0/0.55)] transition-transform active:scale-[0.98]"
						>
							Get started free
							<ArrowRight class="h-5 w-5 transition-transform group-hover:translate-x-1" />
						</a>
						<a
							href="#showcase"
							class="inline-flex h-14 items-center justify-center gap-2 rounded-full px-8 text-base font-semibold text-white ring-1 ring-white/45 transition-colors hover:bg-white/10"
						>
							<Play class="h-4 w-4 fill-white" />
							See the app
						</a>
					</div>
				</ScrollReveal>
			</div>

			<ScrollReveal delay={200} direction="left" class="relative z-10">
				<div class="relative mx-auto w-full max-w-xl overflow-visible px-1 sm:px-4 lg:max-w-none">
					<div class="animate-float relative z-10 overflow-visible">
						<DashboardPreview />
						<HeroFloatingAccents />
					</div>
				</div>
			</ScrollReveal>
		</div>
	</div>
</section>

<style>
	.landing-hero-band {
		background: var(--primary-gradient);
		box-shadow: 0 30px 60px -30px rgb(244 100 14 / 0.6);
	}

	.landing-hero-band::before,
	.landing-hero-band::after {
		content: '';
		position: absolute;
		border-radius: 9999px;
		border: 3rem solid rgb(255 255 255 / 0.1);
		pointer-events: none;
	}

	.landing-hero-band::before {
		width: 28rem;
		height: 28rem;
		top: -12rem;
		right: -8rem;
	}

	.landing-hero-band::after {
		width: 22rem;
		height: 22rem;
		bottom: -12rem;
		left: -8rem;
	}
</style>
