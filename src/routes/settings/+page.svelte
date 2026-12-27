<script lang="ts">
	import DashboardPage from '$lib/components/common/DashboardPage.svelte';
	import PageHeader from '$lib/components/PageHeader.svelte';
	import * as Card from '$lib/components/ui/card';
	import * as Avatar from '$lib/components/ui/avatar';
	import DownloadBackupButton from '$lib/components/common/DownloadBackupButton.svelte';
	import DataHealthCard from '$lib/components/settings/DataHealthCard.svelte';
	import AiUsageCard from '$lib/components/settings/AiUsageCard.svelte';
	import RecentlyDeletedCard from '$lib/components/settings/RecentlyDeletedCard.svelte';
	import LoanTemplatesManager from '$lib/components/settings/LoanTemplatesManager.svelte';
	import PaymentMethodsManager from '$lib/components/settings/PaymentMethodsManager.svelte';
	import PartyIdentityDocumentsManager from '$lib/components/settings/PartyIdentityDocumentsManager.svelte';
	import InstallAppCard from '$lib/components/settings/InstallAppCard.svelte';
	import PushNotificationsCard from '$lib/components/settings/PushNotificationsCard.svelte';
	import EmailNotificationsCard from '$lib/components/settings/EmailNotificationsCard.svelte';
	import AgentAccessCard from '$lib/components/settings/AgentAccessCard.svelte';
	import AutoAttachSignatureCard from '$lib/components/settings/AutoAttachSignatureCard.svelte';
	import { formatAccountRoles } from '$lib/account-roles';
	import { PAGE_DESCRIPTIONS } from '$lib/page-descriptions';

	let { data } = $props();
	const hasPartyLinks = $derived(Boolean(data.hasPartyLinks));
	const rolesLabel = $derived(formatAccountRoles(data.accountRoles ?? []));
	const initials = $derived(
		(data.user?.name ?? data.user?.email ?? 'U')
			.split(/\s+/)
			.slice(0, 2)
			.map((part: string) => part[0]?.toUpperCase() ?? '')
			.join('')
	);
	const sections = $derived([
		{ id: 'settings-templates', label: 'Templates' },
		{ id: 'settings-payments', label: 'Payments' },
		{ id: 'settings-notifications', label: 'Notifications' },
		{ id: 'settings-agents', label: 'Agent access' },
		{ id: 'settings-data', label: 'Data' }
	]);
</script>

<svelte:head><title>Settings</title></svelte:head>

<DashboardPage>
	<PageHeader
		title="Settings"
		description={PAGE_DESCRIPTIONS.settings}
		showPriceToggle={false}
	/>

	<section
		id="settings-account"
		class="hero-orange flex items-center gap-4 p-5 lg:p-6"
		aria-label="Account"
	>
		<Avatar.Root class="size-16 shrink-0 ring-4 ring-white/30 after:hidden">
			<Avatar.Image src={data.user?.image ?? undefined} alt="" />
			<Avatar.Fallback class="bg-white text-lg font-bold text-[#ad4907]">{initials}</Avatar.Fallback>
		</Avatar.Root>
		<div class="min-w-0 space-y-1.5">
			<p class="truncate text-lg leading-tight font-extrabold">{data.user?.name}</p>
			<p class="truncate text-sm text-white/85">{data.user?.email}</p>
			<span
				class="inline-flex w-fit items-center rounded-full bg-white px-2.5 py-1 text-xs font-bold text-[#17181c]"
			>
				{rolesLabel}
			</span>
		</div>
	</section>

	<nav aria-label="Settings sections" class="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 lg:mx-0 lg:px-0">
		{#each sections as section (section.id)}
			<a class="chip shrink-0" href="#{section.id}">{section.label}</a>
		{/each}
	</nav>

	<h2 class="section-label pt-1">Workspace</h2>

	<div id="settings-templates">
		<LoanTemplatesManager
			initialTemplates={data.loanTemplates ?? []}
			borrowers={data.templateBorrowers ?? []}
			investors={data.templateInvestors ?? []}
			groups={data.templateGroups ?? []}
		/>
	</div>

	{#if hasPartyLinks}
		<div id="settings-identity">
			<PartyIdentityDocumentsManager initialDocuments={data.identityDocuments} />
		</div>
	{/if}

	<div id="settings-signing">
		<AutoAttachSignatureCard
			initialEnabled={data.signingPreferences?.autoAttachSignature === true}
			hasSavedSignature={data.hasSavedSignature === true}
		/>
	</div>

	<div id="settings-payments">
		<PaymentMethodsManager initialMethods={data.paymentMethods ?? []} />
	</div>

	<h2 class="section-label pt-1">Preferences</h2>

	<div id="settings-install"><InstallAppCard /></div>
	<div id="settings-notifications" class="space-y-4">
		<PushNotificationsCard initialPreferences={data.pushPreferences} />
		<EmailNotificationsCard
			initialPreferences={data.emailPreferences}
			emailConfigured={data.emailConfigured}
		/>
	</div>
	<div id="settings-agents">
		<AgentAccessCard initialTokens={data.agentTokens} />
	</div>

	{#if data.isPlatformOwner}
		<h2 class="section-label pt-1">Admin</h2>
		<div id="settings-health"><DataHealthCard /></div>
		<div id="settings-usage"><AiUsageCard /></div>
		<div id="settings-deleted"><RecentlyDeletedCard /></div>
	{/if}

	<h2 class="section-label pt-1">Data</h2>

	<Card.Root id="settings-data">
		<Card.Header>
			<Card.Title>Backups</Card.Title>
		</Card.Header>
		<Card.Content class="flex flex-wrap gap-2 max-lg:flex-col max-lg:*:w-full">
			<DownloadBackupButton downloadLabel="Download my data" />
			{#if data.isPlatformOwner}
				<DownloadBackupButton
					downloadLabel="Download all data"
					backupUrl="/api/backup?download=true&scope=all"
				/>
			{/if}
		</Card.Content>
	</Card.Root>
</DashboardPage>
