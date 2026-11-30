<script lang="ts">
	import { goto, invalidate } from '$app/navigation';
	import { page } from '$app/state';
	import DetailHeader from '$lib/components/common/DetailHeader.svelte';
	import LoanDetailContent from './LoanDetailContent.svelte';
	import LoanContractDetailsModal from './LoanContractDetailsModal.svelte';
	import LoanCommissionModal from './LoanCommissionModal.svelte';
	import { canShowMyCommissionCard } from '$lib/commission-edit-slot';
	import LoanForm from './LoanForm.svelte';
	import LoanQuickPaymentDialog, {
		type LoanQuickPaymentKind
	} from './LoanQuickPaymentDialog.svelte';
	import FormPageSkeleton from '$lib/components/common/FormPageSkeleton.svelte';
	import EditFormSheet from '$lib/components/common/EditFormSheet.svelte';
	import LoanCreateModal from '$lib/components/loans/LoanCreateModal.svelte';
	import { createIsMobileOverlay } from '$lib/composables/use-media-query.svelte';
	import { createDuplicateDataFromLoan } from '$lib/loan-duplicate';
	import { encodeJsonForUrl } from '$lib/base64-url';
	import { toast } from '$lib/toast';
	import { formatText } from '$lib/format';
	import type { Borrower, Investor, LoanWithInvestors, PaymentMethod } from '$lib/types';
	import { EMPTY_LOAN_ACCESS, type LoanAccessContext } from '$lib/loan-access';
	import { SHOW_BORROWER_PAYMENTS_UI, SHOW_GROUPS_UI } from '$lib/feature-flags';
	import IPaidSheet from '$lib/components/payment-submissions/IPaidSheet.svelte';

	interface Props {
		loan: LoanWithInvestors;
		investors: Investor[];
		borrowers: Borrower[];
		loadingFormData: boolean;
		access?: LoanAccessContext;
		canSignContract?: boolean;
		paymentMethods?: PaymentMethod[];
	}

	let {
		loan,
		investors,
		borrowers,
		loadingFormData,
		access: accessProp,
		canSignContract = false,
		paymentMethods = []
	}: Props = $props();

	const access = $derived(accessProp ?? EMPTY_LOAN_ACCESS);

	let isEditing = $state(
		page.url.searchParams.get('edit') === '1' &&
			(accessProp?.canAdminEdit ?? false)
	);
	let showContractDetailsModal = $state(false);
	let showCommissionModal = $state(false);
	let quickPaymentKind = $state<LoanQuickPaymentKind | null>(null);
	let showDuplicateModal = $state(false);
	let duplicateSource = $state<LoanWithInvestors | null>(null);
	let editSubmitting = $state(false);
	let editSubmitBlocked = $state(false);
	let editSubmitError = $state<string | null>(null);
	let groupPickerOpen = $state(false);
	let showIPaid = $state(false);
	const mobile = createIsMobileOverlay(
		typeof window !== 'undefined' ? window.matchMedia('(max-width: 1023px)').matches : false
	);

	$effect(() => mobile.init());

	const editFormId = $derived(`loan-detail-edit-${loan.id}`);

	const highlightCommission = $derived(page.url.searchParams.get('commission') === '1');

	$effect(() => {
		if (highlightCommission && canShowMyCommissionCard(access)) {
			showCommissionModal = true;
		}
	});
	const isOverdue = $derived(loan.status === 'Overdue');
	const isPartiallyFunded = $derived(loan.status === 'Partially Funded');
	const showManageGroups = $derived(SHOW_GROUPS_UI && access.canAdminEdit);
	const isBorrowerOnLoan = $derived(access.memberships.includes('borrower'));
	const showIPaidAction = $derived(
		SHOW_BORROWER_PAYMENTS_UI && isBorrowerOnLoan && !access.canAdminEdit
	);

	function handlePayBalance() {
		document
			.getElementById('investors-section')
			?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}

	async function handleDuplicate() {
		let source = loan;
		if (!source.loanContract) {
			try {
				const response = await fetch(`/api/loans/${loan.id}/contract`);
				if (response.ok) {
					const contract = (await response.json()) as {
						customization?: unknown;
					};
					if (contract.customization) {
						source = {
							...loan,
							loanContract: { customization: contract.customization }
						} as typeof loan;
					}
				}
			} catch {
				// Duplicate the money fields even if contract data cannot be loaded.
			}
		}
		if (mobile.matches) {
			duplicateSource = source;
			showDuplicateModal = true;
			return;
		}
		const duplicateData = createDuplicateDataFromLoan(source);
		const encodedData = encodeJsonForUrl(duplicateData);
		goto(`/loans/new?duplicate=${encodeURIComponent(encodedData)}`);
	}

	async function handleDelete() {
		const response = await fetch(`/api/loans/${loan.id}`, { method: 'DELETE' });
		if (!response.ok) throw new Error('Failed to delete loan');
		toast.success('Loan deleted');
		await goto('/loans');
	}

	async function handleComplete() {
		const response = await fetch(`/api/loans/${loan.id}`, {
			method: 'PUT',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				loanData: {
					borrowerId: loan.borrowerId,
					loanName: loan.loanName,
					type: loan.type,
					status: 'Completed',
					dueDate: loan.dueDate,
					freeLotSqm: loan.freeLotSqm,
					notes: loan.notes
				},
				investorData: loan.loanInvestors.map((li) => ({
					investorId: li.investorId,
					amount: li.amount,
					interestRate: li.interestRate,
					sentDate: li.sentDate
				}))
			})
		});
		if (!response.ok) throw new Error('Failed to complete loan');
		toast.success('Loan marked completed');
		await invalidate('app:loans');
	}

	async function handleRefresh() {
		await invalidate('app:loans');
	}

	async function handleEditSuccess() {
		isEditing = false;
		await invalidate('app:loans');
	}
</script>

{#if isEditing && !mobile.matches}
	{#if loadingFormData}
		<FormPageSkeleton sections={2} />
	{:else}
		{#key loan.id}
			<LoanForm
				{investors}
				{borrowers}
				existingLoan={loan}
				onSuccess={handleEditSuccess}
				onCancel={() => (isEditing = false)}
			/>
		{/key}
	{/if}
{:else}
	<div class="dashboard-stack">
		<DetailHeader
			title={loan.loanName}
			description={`${formatText(loan.type)} · ${formatText(loan.status)}`}
			backLabel="Back"
			onBack={() => goto('/loans')}
			onEdit={() => (isEditing = true)}
			onDelete={handleDelete}
			canEdit={access.canAdminEdit}
			canDelete={access.canAdminEdit}
			deleteTitle="Delete Loan"
			deleteDescription="Delete this loan and its investor allocations?"
			showPayBalance={access.canAdminEdit && isPartiallyFunded}
			onPayBalance={handlePayBalance}
			showComplete={access.canAdminEdit && isOverdue}
			onComplete={handleComplete}
			showDuplicate={access.canAdminEdit}
			onDuplicate={handleDuplicate}
			onManageGroups={() => (groupPickerOpen = true)}
			{showManageGroups}
			onContractDetails={() => (showContractDetailsModal = true)}
			onAddPayment={
				access.canAdminEdit ? () => (quickPaymentKind = 'payment') : undefined
			}
			onAddReceivedPayment={
				access.canAdminEdit ? () => (quickPaymentKind = 'received') : undefined
			}
			signContractHref={canSignContract ? `/loans/${loan.id}/sign` : undefined}
			onIPaid={showIPaidAction ? () => (showIPaid = true) : undefined}
			showIPaid={showIPaidAction}
		/>

		<LoanDetailContent
			{loan}
			showHeader={false}
			onRefresh={handleRefresh}
			onRecordPayment={() => (quickPaymentKind = 'received')}
			loanId={loan.id}
			readOnly={!access.canAdminEdit}
			editableInvestorIds={access.editableInvestorIds}
			{paymentMethods}
			{access}
			bind:groupPickerOpen
		/>

		{#if access.canAdminEdit}
			<LoanQuickPaymentDialog
				{loan}
				kind={quickPaymentKind}
				open={quickPaymentKind !== null}
				onOpenChange={(open) => {
					if (!open) quickPaymentKind = null;
				}}
				onSuccess={handleRefresh}
				allowedInvestorIds={access.canAdminEdit ? null : access.editableInvestorIds}
			/>
		{/if}
	</div>
{/if}

{#if isEditing && mobile.matches}
	<EditFormSheet
		open={true}
		onOpenChange={(open) => {
			if (!open) isEditing = false;
		}}
		title={formatText(loan.loanName)}
		description="Update loan details and investor allocations"
		formId={editFormId}
		isSubmitting={editSubmitting}
		submitDisabled={editSubmitBlocked}
		error={editSubmitError}
		isEditMode={true}
		submitLabel={editSubmitting ? 'Updating...' : 'Update Loan'}
	>
		{#if loadingFormData}
			<FormPageSkeleton showHeader={false} sections={2} />
		{:else}
			{#key loan.id}
				<LoanForm
					{investors}
					{borrowers}
					existingLoan={loan}
					formId={editFormId}
					showFormHeader={false}
					bind:isSubmitting={editSubmitting}
					bind:submitBlocked={editSubmitBlocked}
					bind:submitError={editSubmitError}
					onSuccess={handleEditSuccess}
					onCancel={() => (isEditing = false)}
				/>
			{/key}
		{/if}
	</EditFormSheet>
{/if}

<LoanCreateModal
	open={showDuplicateModal}
	onOpenChange={(open) => {
		showDuplicateModal = open;
		if (!open) duplicateSource = null;
	}}
	{investors}
	{borrowers}
	duplicateData={
		showDuplicateModal
			? createDuplicateDataFromLoan(duplicateSource ?? loan)
			: null
	}
	onSuccess={handleRefresh}
/>

<LoanContractDetailsModal
	{loan}
	open={showContractDetailsModal}
	onOpenChange={(open) => (showContractDetailsModal = open)}
	canEdit={access.canAdminEdit}
	{borrowers}
	{investors}
	onSaved={handleRefresh}
/>

<IPaidSheet
	open={showIPaid}
	onOpenChange={(open) => (showIPaid = open)}
	loanId={loan.id}
	onSuccess={handleRefresh}
/>

{#if canShowMyCommissionCard(access)}
	<LoanCommissionModal
		{loan}
		open={showCommissionModal}
		onOpenChange={(open) => (showCommissionModal = open)}
		onSaved={handleRefresh}
	/>
{/if}
