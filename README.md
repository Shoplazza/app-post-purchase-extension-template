# Post-purchase extension template

Shows a page between payment and the thank-you page, so the buyer can add an offer to the order they just paid for. Create one with the Shoplazza CLI:

```bash
shoplazza app extension create --type checkout_post_purchase --name upsell
shoplazza app dev      # try it on your development store
shoplazza app deploy   # release it with your app
```

An app can have one post-purchase extension. It has two entries, built and deployed together as one extension:

| Entry | What it does |
|---|---|
| `src/should-redirect.js` | Runs on the platform after payment and decides whether to show the page |
| `src/index.js` | The page the buyer sees |

The extension id is written back to `shoplazza.extension.toml` after the first `app dev` / `app deploy`. Keep it, and don't rename the entries or the `shouldRedirect` export: the CLI looks for them.

## shouldRedirect

```js
export async function shouldRedirect({ shop, order, changeset }) { ... }
```

Input:

| Field | Content |
|---|---|
| `shop` | `{ id, domain }` |
| `settings` | `{ store: {} }`. Reserved for store settings; always empty for now |
| `order` | `{ id, orderNo, currencyCode, total, subTotal, lineItems: [{ productId, variantId, quantity, price }] }` |
| `changeset.inputToken` | Pass it to your app backend, which uses it to build a signed changeset for this order |
| `changeset.addonId` | The id of this post-purchase offer record, so you don't have to decode `inputToken`. Empty if it can't be read |

The template does two calls:

1. Your app server's offer endpoint, with `inputToken` as the bearer token. It returns a signed `changesetToken` for the product to offer (see `offer-server/`).
2. The store's `POST https://{shop.domain}/api/checkout/v2/addon/changeset/calculate`, with the same bearer token and `{ order_id, activity_type: "post_purchase", changeset_token, stage: "render" }`. It returns what the buyer would pay: `price`, `offer_price`, `discount`, `tax`, `shipping`, `total`, the `variant`, and `status` / `show`. Show the page only when `status` is `processed` and `show` is `true`.

Return `{ redirect: true, changeset: { token, total }, data }` to show the page. `token` and `total` are required; use the `total` from calculate, because it is checked again when the buyer pays and a different amount fails with `price_changed`. Returning `redirect: false`, throwing, running longer than 3.5 seconds (including both calls) or returning another shape skips the page and the buyer goes straight to the thank-you page.

`data` is up to 256KB and is handed to the page unchanged. The page runs in the buyer's browser, so never put secrets in it. The platform also passes `changeset.total` to the page as `postPurchase.total`.

## Offer endpoint (`offer-server/`)

`offer-server/server.js` is an example for your app server (Node.js 18+, no dependencies):

```bash
SHOPLAZZA_CLIENT_ID=<client id> SHOPLAZZA_CLIENT_SECRET=<client secret> OFFER_VARIANT_ID=<variant to offer> node offer-server/server.js
```

Deploy it at a public HTTPS address and put that address in `OFFER_URL` in `src/should-redirect.js`. Keep the client secret on your server only.

Both tokens are HS256 JWTs signed with your app's client secret:

| Token | Signed by | Claims |
|---|---|---|
| `input_token` | the platform | `iss` = `pikachu`, `aud` = your client id, `typ` = `input`, `store_id`, `order_id`, `addon_id`, `line_items`, `currency`, `country_code`, `locale`, `iat`, `exp` |
| `changeset_token` | your app server | `iss` = your client id, `sub` = the order id, `jti`, `iat` (not before the order was paid), `exp`, `changes` |

`changes` holds exactly one item: `{ "type": "add_variant", "variant_id": "...", "quantity": 1, "discount": { "value_type": "percentage", "value": "10", "title": "10% off" } }`. `value_type` is `percentage` (0-99) or `fixed_amount` (not negative); `value` has at most 2 decimals; `title` is required when `value` is above 0. The variant must not already be in the order.

## The page

`src/script.html` reads the offer and buys it:

| API | Use |
|---|---|
| `CheckoutAPI.extension.getPageData()` | `data` from `shouldRedirect`, plus `postPurchase: { status, total, currency, expiresAt, serverTime }` filled by the platform |
| `CheckoutAPI.postPurchase.applyChangeset(params?)` | Buys the offer. Returns `status`: `processed`, `partially_processed`, `unprocessed` or `processing`. On `price_changed`, show `price.total` and call again with `{ expectedTotal }` once the buyer confirms |
| `CheckoutAPI.step.goToThankyouPage()` | Leaves the page |

Replace `OFFER_URL` in `src/should-redirect.js` with your app server before you deploy.
