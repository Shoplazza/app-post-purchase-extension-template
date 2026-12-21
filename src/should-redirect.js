// Runs on the platform after payment, before the thank-you page.
// Return { redirect: true, changeset, data } to show the post-purchase page;
// anything else (redirect false, an error, a bad shape, or more than 3.5s)
// skips it.
//
// input: { shop: { id, domain }, settings: { store: {} }, order: { id, orderNo, currencyCode, total, subTotal, lineItems },
//          changeset: { inputToken, addonId } }

// What to offer. Set one of the two; with both empty the page is never shown.
const VARIANT_ID = ''; // a fixed variant id
const PRODUCT_ID = ''; // or a product id: offers its first in-stock variant
// Optional discount on the offer. Set to null for none.
const DISCOUNT = { valueType: 'percentage', value: '10', title: '10% off' };

// Leave empty and the platform signs the offer with your app's client secret.
// Set it to your app server's endpoint to sign it yourself (see "Sign it
// yourself" in README.md).
const SIGN_URL = '';

// Picks a variant that is in stock and not already in the order; '' if none.
async function pickVariant(shop, order) {
  const inOrder = new Set((order.lineItems || []).map(item => String(item.variantId)));
  if (VARIANT_ID) return inOrder.has(VARIANT_ID) ? '' : VARIANT_ID;
  if (!PRODUCT_ID) return '';
  const res = await fetch(`https://${shop.domain}/api/products/${encodeURIComponent(PRODUCT_ID)}`);
  if (!res.ok) return '';
  const body = await res.json();
  const variants = (body && body.data && body.data.product && body.data.product.variants) || [];
  const variant = variants.find(v => v.available && !inOrder.has(String(v.id)));
  return variant ? String(variant.id) : '';
}

// Sends the offer to your app server, which returns a changeset token signed
// with your app's client secret.
async function signYourself(inputToken, change) {
  const res = await fetch(SIGN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${inputToken}` },
    body: JSON.stringify({ change }),
  });
  if (!res.ok) return '';
  const body = await res.json();
  return (body && body.changesetToken) || '';
}

export async function shouldRedirect({ shop, order, changeset }) {
  const variantId = await pickVariant(shop, order);
  if (!variantId) return { redirect: false };

  const change = { type: 'add_variant', variantId, quantity: 1 };
  if (DISCOUNT) change.discount = DISCOUNT;

  // Handed to the page unchanged, next to the postPurchase the platform fills
  // in (product, price, total). Up to 256KB; the page is public to the buyer,
  // so never put secrets here.
  const data = {};

  if (!SIGN_URL) {
    return { redirect: true, changeset: { changes: [change] }, data };
  }
  const token = await signYourself(changeset.inputToken, change);
  return token ? { redirect: true, changeset: { token }, data } : { redirect: false };
}
