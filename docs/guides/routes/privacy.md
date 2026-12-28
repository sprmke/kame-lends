# Privacy Policy

**Route:** `/privacy`  
**Status:** Documented

## Behavior

A static page rendered by the shared legal layout (`LegalPage`): title, summary, a "Last updated" date and plain-language sections. It covers what the app stores, how it is used, who can see a loan, service providers, retention and choices, security and contact.

The AI paragraphs name the providers that process data: receipt scans (the image plus the known lender and borrower names the prompt matches against) can go to Anthropic, OpenAI, Google or Groq (tried in order; when one fails, the next may receive the same scan); an image attached to an Ask Kame question goes through the same receipt chain, so it can reach Groq; Ask Kame questions go to Anthropic, OpenAI or Google (today Google only; Anthropic and OpenAI are named ahead of the assistant chain switch for #62, PR #83) and include the records the assistant looked up, the recent messages of the conversation and a short summary of older questions in it. A conversation is deleted about 90 days after its last activity (`AI_ASSISTANT_RETENTION_DAYS`, on `updatedAt`, which renaming, archiving and pinning also reset), when the lazy cleanup next runs. A chat the user deletes is soft-deleted at once and removed about a week later, when the same cleanup next runs.

Update the page and its "Last updated" date whenever a provider joins or leaves a chain in `src/lib/server/ai/features.ts`, or the retention changes.

## Load / actions

None. No `+page.server.ts`.

## Validation

None.

## Permissions

Meant to be public, but today `src/hooks.server.ts` treats only `/` and `/signin` as public, so signed-out visitors are redirected to sign-in (tracked in #94).

## Edge cases

None. The page is static.

## Implementation map

- UI: `src/routes/privacy/+page.svelte`
- Layout: `src/lib/components/legal/LegalPage.svelte`
- AI provider chains: `src/lib/server/ai/features.ts`
- Architecture note: `docs/architecture/ai-platform.md` (Cost and privacy)

## Host-facing knowledge

The policy is general wording for the workspace owner and the people on a loan. Questions about it go to the workspace owner.
