<script lang="ts">
	import Logo from '$lib/components/Logo.svelte';
	import ThemeToggle from '$lib/components/theme/ThemeToggle.svelte';
	import { Button } from '$lib/components/ui/button';
	import { ArrowDownLeft, BellRing, ShieldCheck } from 'lucide-svelte';

	let { data } = $props();
</script>

<svelte:head><title>Sign In</title></svelte:head>

<div class="flex min-h-dvh flex-col bg-card lg:grid lg:grid-cols-2 lg:gap-4 lg:bg-background lg:p-4">
	<section
		class="signin-band relative flex flex-col overflow-hidden px-6 pt-safe-offset-md pb-14 lg:rounded-[2rem] lg:px-12 lg:pt-10 lg:pb-12"
		aria-label="Kame Lends"
	>
		<div class="relative z-10 flex items-center justify-between">
			<Logo size="lg" showIcon={true} gradient={true} />
			<ThemeToggle />
		</div>

		<div class="relative z-10 mt-8 max-w-md lg:mt-auto">
			<h2
				class="font-display text-[2rem] leading-[1.1] font-extrabold tracking-tight text-foreground lg:text-[3.25rem]"
			>
				Every loan.<br />Every payment.<br /><span class="text-primary-strong">On time.</span>
			</h2>
			<p
				class="mt-4 inline-flex items-center gap-2 rounded-full bg-card px-3 py-1.5 text-xs font-semibold text-foreground shadow-[var(--shadow-card)]"
			>
				<ShieldCheck class="size-4 text-primary-strong" aria-hidden="true" />
				Loans, investors, and bank loans in one place
			</p>
		</div>

		<div class="relative z-10 mt-8 grid max-w-sm gap-3 lg:mt-12 lg:mb-auto" aria-hidden="true">
			<div class="surface-card flex items-center gap-3 px-4 py-3 lg:ml-10">
				<span class="icon-tile-sm bg-success-soft text-success"><ArrowDownLeft /></span>
				<div class="min-w-0">
					<p class="text-xs text-muted-foreground">Payment received</p>
					<p class="text-base font-bold text-success tabular-nums">+₱12,500</p>
				</div>
			</div>
			<div class="surface-card mr-10 flex items-center gap-3 px-4 py-3 lg:mr-0">
				<span class="icon-tile-sm"><BellRing /></span>
				<div class="min-w-0">
					<p class="text-xs text-muted-foreground">Due this week</p>
					<p class="text-base font-bold">3 loans</p>
				</div>
			</div>
		</div>
	</section>

	<main
		class="relative z-10 -mt-8 flex flex-1 flex-col rounded-t-[2rem] bg-card px-6 pt-8 pb-safe-offset-md shadow-[0_-12px_32px_-20px_rgb(16_17_20/0.25)] lg:mt-0 lg:items-center lg:justify-center lg:rounded-[2rem] lg:shadow-[var(--shadow-card)]"
	>
		<div class="w-full max-w-sm space-y-6">
			<div class="space-y-1.5">
				<h1 class="text-[1.75rem] leading-tight font-extrabold tracking-tight">Welcome back</h1>
				<p class="text-sm text-muted-foreground">Sign in to manage your loans.</p>
			</div>

			{#if data.error}
				<p
					class="rounded-2xl bg-destructive-soft px-4 py-3 text-sm font-medium text-destructive"
					role="alert"
				>
					{data.error}
				</p>
			{/if}

			<div class="space-y-3">
				<form method="POST" action="?/signIn">
					<input type="hidden" name="providerId" value="google" />
					<input type="hidden" name="callbackUrl" value={data.callbackUrl} />
					<Button type="submit" size="lg" class="h-14 w-full gap-3 rounded-2xl text-[15px]">
						<span class="grid size-8 place-items-center rounded-full bg-white">
							<svg viewBox="0 0 24 24" aria-hidden="true" class="size-[18px]">
								<path
									d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
									fill="#4285F4"
								/>
								<path
									d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
									fill="#34A853"
								/>
								<path
									d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
									fill="#FBBC05"
								/>
								<path
									d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
									fill="#EA4335"
								/>
							</svg>
						</span>
						Continue with Google
					</Button>
				</form>

				{#if data.devLogin}
					<div class="flex items-center gap-3 py-1 text-xs text-muted-foreground" aria-hidden="true">
						<span class="h-px flex-1 bg-border"></span>
						or
						<span class="h-px flex-1 bg-border"></span>
					</div>
					<form method="POST" action="?/devSignIn">
						<Button type="submit" variant="outline" size="lg" class="h-14 w-full rounded-2xl">
							Use local test account
						</Button>
					</form>
				{/if}
			</div>

			<p class="text-center text-xs leading-relaxed text-muted-foreground">
				By continuing, you agree to our <a
					class="font-medium text-foreground underline underline-offset-2"
					href="/terms">Terms of Service</a
				>
				and
				<a class="font-medium text-foreground underline underline-offset-2" href="/privacy"
					>Privacy Policy</a
				>.
			</p>
		</div>
	</main>
</div>

<style>
	.signin-band {
		background:
			radial-gradient(120% 80% at 100% 0%, rgb(255 122 27 / 0.22), transparent 60%),
			linear-gradient(180deg, #ffe8d4 0%, #fff4ea 100%);
	}

	.signin-band::after {
		content: '';
		position: absolute;
		right: -6rem;
		bottom: -6rem;
		width: 18rem;
		height: 18rem;
		border-radius: 9999px;
		border: 2.5rem solid rgb(255 255 255 / 0.45);
		pointer-events: none;
	}

	:global(.dark) .signin-band {
		background:
			radial-gradient(120% 80% at 100% 0%, rgb(255 122 27 / 0.25), transparent 60%),
			linear-gradient(180deg, #2a1c12 0%, #17181c 100%);
	}

	:global(.dark) .signin-band::after {
		border-color: rgb(255 255 255 / 0.05);
	}
</style>
