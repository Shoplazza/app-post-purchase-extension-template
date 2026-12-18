// Runs on the platform after payment, before the thank-you page.
// Return { redirect: true, changeset, data } to show the post-purchase page;
// anything else (redirect false, an error, a bad shape, or more than 3.5s in
// total, including the calls below) skips it.
//
// input: { shop: { id, domain }, settings: { store: {} }, order: { id, orderNo, currencyCode, total, subTotal, lineItems },
//          changeset: { inputToken, addonId } }

// Your app server's offer endpoint (see "Offer endpoint" in README.md). Replace before you deploy.
const OFFER_URL = 'https://your-app.example.com/api/post-purchase/offer';
const CALCULATE_PATH = '/api/checkout/v2/addon/changeset/calculate';

async function postJSON(url, token, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  return res.ok ? res.json() : null;
}

export async function shouldRedirect({ shop, order, changeset }) {
  // 1. Ask your app server what to offer. It checks inputToken and returns a
  //    changeset token signed with your app's client secret.
  const offer = await postJSON(OFFER_URL, changeset.inputToken, { shopId: shop.id, orderId: order.id, addonId: changeset.addonId });
  if (!offer || !offer.offer || !offer.changesetToken) return { redirect: false };

  // 2. Ask the store what the buyer would pay for it: price, discount, tax,
  //    shipping and total. Only the store can compute the total.
  const body = await postJSON(`https://${shop.domain}${CALCULATE_PATH}`, changeset.inputToken, {
    order_id: order.id,
    activity_type: 'post_purchase',
    changeset_token: offer.changesetToken,
    stage: 'render',
  });
  const quote = (body && body.data) || {};
  if (quote.status !== 'processed' || quote.show !== true || !quote.total) return { redirect: false };

  const variant = quote.variant || {};
  return {
    redirect: true,
    // token and total are required; total is checked again when the buyer pays.
    changeset: { token: offer.changesetToken, total: String(quote.total) },
    // Shown by the page through CheckoutAPI.extension.getPageData(). Up to 256KB;
    // the page is public to the buyer, so never put secrets here.
    data: {
      title: [variant.title, variant.variant_title].filter(Boolean).join(' - '),
      image: variant.image || '',
      price: quote.price,
      offerPrice: quote.offer_price,
      discountTitle: quote.discount_title,
    },
  };
}
