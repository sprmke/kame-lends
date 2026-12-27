# Privacy Policy

**Route:** `/privacy`  
**Status:** Documented

## Behavior

A static page rendered by the shared legal layout (`LegalPage`): title, summary, a "Last updated" date and plain-language sections. It covers what the app stores, how it is used, who can see a loan, service providers, retention and choices, security and contact.

The AI paragraphs name the providers that process data: receipt scans can go to Anthropic, OpenAI, Google or Groq (tried in order; when one fails, the next may receive the same scan); Ask Kame questions go to Anthropic, OpenAI or Google and include the records the assistant looked up, the recent messages of the conversation and a short summary of older questions in it. Conversations are deleted after about 90 days (`AI_ASSISTANT_RETENTION_DAYS`), when the lazy cleanup next runs, and can be deleted sooner by the user.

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
