<script lang="ts">
	import { formatText } from '$lib/format';
	import { Mail, MapPin, Phone } from 'lucide-svelte';

	interface Props {
		name: string;
		email?: string | null;
		contactNumber?: string | null;
		address?: string | null;
	}

	let { name, email, contactNumber, address }: Props = $props();

	const initials = $derived(
		name
			.trim()
			.split(/\s+/)
			.slice(0, 2)
			.map((part) => part[0]?.toUpperCase() ?? '')
			.join('') || '?'
	);
	const telHref = $derived(contactNumber ? `tel:${contactNumber.replace(/[^\d+]/g, '')}` : null);
	const rows = $derived([
		{ label: 'Email Address', value: email, icon: Mail },
		{ label: 'Contact Number', value: contactNumber, icon: Phone },
		{ label: 'Address', value: address, icon: MapPin }
	]);
</script>

<section class="surface-card overflow-hidden" aria-label="Contact details">
	<div class="flex items-center gap-3.5 bg-primary-tint p-4 sm:p-5">
		<span
			class="btn-gradient flex size-14 shrink-0 items-center justify-center rounded-full font-display text-lg font-bold text-primary-foreground"
			aria-hidden="true"
		>
			{initials}
		</span>
		<div class="min-w-0 flex-1">
			<p class="text-xs text-foreground/70">Full Name</p>
			<p class="line-clamp-2 font-display text-lg leading-tight font-bold [overflow-wrap:anywhere]">{formatText(name)}</p>
		</div>
		<div class="flex shrink-0 items-center gap-2">
			{#if email}
				<a
					href="mailto:{email}"
					class="flex size-11 items-center justify-center rounded-full bg-card text-primary-strong shadow-card transition-colors hover:bg-primary-soft"
					aria-label="Email {formatText(name)}"
				>
					<Mail class="size-[18px]" />
				</a>
			{/if}
			{#if telHref}
				<a
					href={telHref}
					class="btn-gradient flex size-11 items-center justify-center rounded-full text-primary-foreground"
					aria-label="Call {formatText(name)}"
				>
					<Phone class="size-[18px]" />
				</a>
			{/if}
		</div>
	</div>

	<div class="divide-y divide-border">
		{#each rows as row (row.label)}
			{@const Icon = row.icon}
			<div class="flex min-w-0 items-start gap-3 px-4 py-3.5 sm:px-5">
				<span class="icon-tile-sm mt-0.5 shrink-0" aria-hidden="true">
					<Icon class="size-4" />
				</span>
				<div class="min-w-0">
					<p class="text-xs text-muted-foreground">{row.label}</p>
					<p class="text-[15px] font-semibold [overflow-wrap:anywhere]">
						{row.value ? formatText(row.value) : '-'}
					</p>
				</div>
			</div>
		{/each}
	</div>
</section>
