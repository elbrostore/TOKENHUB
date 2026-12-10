# OGAds-only rewards integration

TOKENHUB uses OGAds as its only external offer provider. Do not add another offerwall provider or generic provider credentials.

## Required server-side secrets
- `OGADS_API_KEY`: authenticates the OGAds offer catalog request.
- `OFFERWALL_SECRET_KEY`: legacy environment-variable name currently used only to authenticate the OGAds postback URL. Do not remove it until the postback function is migrated and OGAds is updated with the matching key.
- Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions.

Never place any of these secrets in Vercel client-side environment variables or commit them to GitHub.

## OGAds conversion flow
1. A signed-in TOKENHUB user loads the OGAds catalog.
2. TOKENHUB includes the authenticated user UUID as `aff_sub4` and creates a unique click UUID as `aff_sub` when the user opens an offer.
3. OGAds sends its configured postback to the `offerwall-postback` Edge Function.
4. The function validates the shared key and references, then calls the idempotent `process_offerwall_transaction` database function.
5. Tokens are credited only after a valid provider callback. Repeated callbacks for the same click and offer must not credit twice.

## Provider scope
- OGAds is the only supported offer provider.
- The legacy generic `provider-callback` adapter and Offerwall.me launch flow are not part of the OGAds integration.
- Do not delete existing wallet, transaction, provider-event, or user data as part of provider cleanup.
- OGAds reversal/chargeback handling remains unavailable until OGAds documents a reversal callback parameter.
