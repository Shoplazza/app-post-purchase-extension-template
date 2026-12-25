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
| `src/index.js` | Registers the page the buyer sees, `src/App.jsx` |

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
| `changeset.inputToken` | Only needed when you sign the offer yourself: send it to your app server |
| `changeset.addonId` | The id of this post-purchase offer record. Empty if it can't be read |

Return the offer, and the platform signs it with your app's client secret and works out what the buyer pays:

```js
return {
  redirect: true,
  changeset: {
    changes: [{ type: 'add_variant', variantId: '...', quantity: 1, discount: { valueType: 'percentage', value: '10', title: '10% off' } }],
  },
  data: {},
};
```

| Field | Rule |
|---|---|
| `redirect` | `true` to show the page |
| `changeset.changes` | Exactly one item |
| `type` | `add_variant` |
| `variantId` | Required. Must not already be in the order |
| `quantity` | Optional, defaults to 1 |
| `discount` | Optional: `valueType` (`percentage` or `fixed_amount`), `value`, `title` |
| `changeset.reference` | Optional. Your own reference, handed back to you on the order |
| `data` | Optional, up to 256KB, handed to the page unchanged. The page runs in the buyer's browser, so never put secrets in it |

When you return `changes`, don't return `token`. Returning `redirect: false`, throwing, running longer than 3.5 seconds or returning another shape skips the page and the buyer goes straight to the thank-you page.

The template picks the offer from the constants at the top of `src/should-redirect.js`: a fixed `VARIANT_ID`, or a `PRODUCT_ID` whose first in-stock variant it reads from the store's `GET https://{shop.domain}/api/products/{productId}`. Variants already in the order are skipped. Set one of them before you deploy; with both empty the page is never shown.

## The page

`src/App.jsx` is a React component that reads the offer and buys it. The post-purchase page provides React as `window.React` and renders the component itself, so don't install or import the `react` package. Write styles in the component, as the template does with a `<style>` element: a separate CSS file isn't deployed.

It uses these APIs, all on `window.CheckoutAPI`:

| API | Use |
|---|---|
| `CheckoutAPI.extension.getPageData()` | `data` from `shouldRedirect`, plus `postPurchase` filled by the platform: `status`, `total`, `currency`, `expiresAt`, `serverTime`, `product` (`title`, `variantTitle`, `image`, `images`, ...) and `price` (`price`, `discount`, `discountTitle`, `offerPrice`, `tax`, `shipping`, `total`, ...) |
| `CheckoutAPI.postPurchase.applyChangeset(params?)` | Buys the offer. Returns `status`: `processed`, `partially_processed`, `unprocessed` or `processing`. On `price_changed`, show `price.total` and call again with `{ expectedTotal }` once the buyer confirms |
| `CheckoutAPI.step.goToThankyouPage()` | Leaves the page |

The page shows the product and price from `postPurchase`, so `data` doesn't need to carry them.

## Sign it yourself

Set `SIGN_URL` in `src/should-redirect.js` to an endpoint on your app server. `shouldRedirect` then posts the offer there with `inputToken` as the bearer token, and returns `{ redirect: true, changeset: { token } }` with the token your server signs. Leave out `total`; the platform works it out. Keep the client secret on your server only.

Both tokens are HS256 JWTs signed with your app's client secret:

| Token | Signed by | Claims |
|---|---|---|
| `input_token` | the platform | `iss` (a fixed platform value), `aud` = your client id, `typ` = `input`, `store_id`, `order_id`, `addon_id`, `line_items`, `currency`, `country_code`, `locale`, `iat`, `exp` |
| `changeset_token` | your app server | `iss` = your client id, `sub` = the order id, `jti`, `iat` (not before the order was paid), `exp`, `changes` |

In the token, `changes` uses snake_case: `{ "type": "add_variant", "variant_id": "...", "quantity": 1, "discount": { "value_type": "percentage", "value": "10", "title": "10% off" } }`.
