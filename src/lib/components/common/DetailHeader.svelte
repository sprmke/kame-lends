<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import * as Dialog from '$lib/components/ui/dialog';
	import PriceVisibilityToggle from './PriceVisibilityToggle.svelte';
	import { formatText } from '$lib/format';
	import { createIsMobileShell } from '$lib/composables/use-media-query.svelte';
	import RegisterMobileHeroActions from '$lib/components/layout/RegisterMobileHeroActions.svelte';
	import PageBackHeader from '$lib/components/common/PageBackHeader.svelte';
	import { createLoanActionItems } from '$lib/components/common/action-buttons';
	import ResponsiveOverflowMenu from '$lib/components/common/ResponsiveOverflowMenu.svelte';
	import { AlertCircle, CheckCircle, MoreHorizontal } from 'lucide-svelte';

	interface Props {
		title: string;
		description?: string;
		backLabel: string;
		onBack: () => void;
		onEdit?: () => void;
		onDelete: () => Promise<void>;
		deleteTitle: string;
		deleteDescription: string;
		canEdit?: boolean;
		canDelete?: boolean;
		deleteWarning?: string;
		onComplete?: () => Promise<void>;
		showComplete?: boolean;
		completeTitle?: string;
		completeDescription?: string;
		onPayBalance?: () => void;
		showPayBalance?: boolean;
		onViewLoan?: () => void;
		showViewLoan?: boolean;
		onDuplicate?: () => void;
		showDuplicate?: boolean;
		onManageGroups?: () => void;
		showManageGroups?: boolean;
		onContractDetails?: () => void;
		showPriceToggle?: boolean;
		onAddPayment?: () => void;
		onAddReceivedPayment?: () => void;
		showIPaid?: boolean;
		onIPaid?: () => void;
		signContractHref?: string;
	}

	let {
		title,
		description,
		backLabel,
		onBack,
		onEdit,
		onDelete,
		deleteTitle,
		deleteDescription,
		canEdit = true,
		canDelete = true,
		deleteWarning,
		onComplete,
		showComplete = false,
		completeTitle = 'Complete Loan',
		completeDescription = 'Are you sure you want to mark this loan as completed?',
		onPayBalance,
		showPayBalance = false,
		onViewLoan,
		showViewLoan = false,
		onDuplicate,
		showDuplicate = false,
		onManageGroups,
		showManageGroups = false,
		onContractDetails,
		showPriceToggle = true,
		onAddPayment,
		onAddReceivedPayment,
		showIPaid = false,
		onIPaid,
		signContractHref
	}: Props = $props();

	let showDeleteConfirm = $state(false);
	let showCompleteConfirm = $state(false);
	let isDeleting = $state(false);
	let isCompleting = $state(false);

	const isMobileShell = createIsMobileShell(false);

	$effect(() => isMobileShell.init());

	async function handleDelete() {
		isDeleting = true;
		try {
			await onDelete();
			showDeleteConfirm = false;
		} catch (error) {
			console.error('Error deleting:', error);
		} finally {
			isDeleting = false;
		}
	}

	async function handleComplete() {
		if (!onComplete) return;
		isCompleting = true;
		try {
			await onComplete();
			showCompleteConfirm = false;
		} catch (error) {
			console.error('Error completing:', error);
		} finally {
			isCompleting = false;
		}
	}

	const actionItems = $derived(
		createLoanActionItems({
			canEdit,
			onEdit,
			showDuplicate,
			onDuplicate,
			showManageGroups,
			onManageGroups,
			onAddPayment,
			onAddReceivedPayment,
			showPayBalance,
			onPayBalance,
			onContractDetails,
			showComplete,
			onComplete: onComplete ? () => (showCompleteConfirm = true) : undefined,
			showViewLoan,
			onViewLoan,
			canDelete,
			onDelete: canDelete ? () => (showDeleteConfirm = true) : undefined
		})
	);
</script>

{#snippet heroActions()}
	<ResponsiveOverflowMenu items={actionItems} ariaLabel="Actions" sheetTitle="Actions">
		{#snippet trigger({ props })}
			<Button
				{...props}
				variant="outline"
				size="sm"
				class="touch-target h-10 shrink-0 px-2 md:h-8 md:px-3"
				adaptToMobileHero
				title="Actions"
				aria-label="Actions"
			>
				<MoreHorizontal class="h-4 w-4" />
			</Button>
		{/snippet}
	</ResponsiveOverflowMenu>
{/snippet}

{#if actionItems.length > 0}
	<RegisterMobileHeroActions snippet={heroActions} active={isMobileShell.matches} />
{/if}

<div class="lg:hidden">
	<PageBackHeader {title} {description} {backLabel} {onBack}>
		{#snippet actions()}
			{#if showIPaid && onIPaid}
				<Button type="button" size="sm" class="min-h-11 w-full" onclick={onIPaid}>
					I paid
				</Button>
			{/if}
			{#if signContractHref}
				<Button href={signContractHref} size="sm" class="w-full">
					Sign contract
				</Button>
			{/if}
		{/snippet}
	</PageBackHeader>
</div>

<div class="hidden items-start justify-between gap-4 lg:flex">
	<PageBackHeader {title} {description} {backLabel} {onBack} class="min-w-0 flex-1">
		{#snippet titleAddon()}
			{#if showPriceToggle}
				<PriceVisibilityToggle />
			{/if}
		{/snippet}
	</PageBackHeader>

	{#if (actionItems.length > 0 && !isMobileShell.matches) || signContractHref || (showIPaid && onIPaid)}
		<div class="flex shrink-0 items-center justify-end gap-2 pt-1">
			{#if showIPaid && onIPaid}
				<Button type="button" size="sm" class="min-h-11" onclick={onIPaid}>I paid</Button>
			{/if}
			{#if signContractHref}
				<Button href={signContractHref} variant="outline" size="sm">Sign contract</Button>
			{/if}
			{#if actionItems.length > 0 && !isMobileShell.matches}
				{@render heroActions()}
			{/if}
		</div>
	{/if}
</div>

<Dialog.Root bind:open={showDeleteConfirm}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title class="flex items-center gap-2">
				<AlertCircle class="h-5 w-5 text-destructive" />
				{formatText(deleteTitle)}
			</Dialog.Title>
			<Dialog.Description class="mt-2">
				{#if canDelete}
					{formatText(deleteDescription)}
				{:else}
					{formatText(deleteWarning)}
				{/if}
			</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button variant="outline" onclick={() => (showDeleteConfirm = false)} disabled={isDeleting}>
				{canDelete ? 'Cancel' : 'Close'}
			</Button>
			{#if canDelete}
				<Button variant="destructive" onclick={handleDelete} disabled={isDeleting}>
					{isDeleting ? 'Deleting...' : 'Yes, Delete'}
				</Button>
			{/if}
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>

<Dialog.Root bind:open={showCompleteConfirm}>
	<Dialog.Content>
		<Dialog.Header>
			<Dialog.Title class="flex items-center gap-2">
				<CheckCircle class="h-5 w-5 text-chart-2" />
				{formatText(completeTitle)}
			</Dialog.Title>
			<Dialog.Description>{formatText(completeDescription)}</Dialog.Description>
		</Dialog.Header>
		<Dialog.Footer>
			<Button
				variant="outline"
				onclick={() => (showCompleteConfirm = false)}
				disabled={isCompleting}
			>
				Cancel
			</Button>
			<Button
				onclick={handleComplete}
				disabled={isCompleting}
				class="bg-chart-2 text-white hover:bg-chart-2/90"
			>
				{isCompleting ? 'Completing...' : 'Yes, Complete'}
			</Button>
		</Dialog.Footer>
	</Dialog.Content>
</Dialog.Root>
