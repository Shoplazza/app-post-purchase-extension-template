// Example offer endpoint for the post-purchase extension. Run it on your app
// server: it checks the input_token the platform signed for this order, picks
// the product to offer and signs a changeset_token for it. Both tokens are
// HS256 JWTs signed with your app's client secret.
//
//   SHOPLAZZA_CLIENT_ID=... SHOPLAZZA_CLIENT_SECRET=... OFFER_VARIANT_ID=... node server.js
//
// Node.js 18+, no dependencies. Replace the offer logic with your own.
const http = require('node:http');
const crypto = require('node:crypto');

const CLIENT_ID = process.env.SHOPLAZZA_CLIENT_ID;
const CLIENT_SECRET = process.env.SHOPLAZZA_CLIENT_SECRET;
const VARIANT_ID = process.env.OFFER_VARIANT_ID; // the variant to offer; it must not be in the order
const DISCOUNT_PERCENT = process.env.OFFER_DISCOUNT_PERCENT || '10'; // 0-99
const PORT = Number(process.env.PORT || 3000);
const CHANGESET_TTL_SECONDS = 10 * 60;
const INPUT_ISSUER = 'pikachu'; // the platform signs input tokens with this issuer
const INPUT_TYPE = 'input';

const b64url = buf => Buffer.from(buf).toString('base64url');
const hmac = data => crypto.createHmac('sha256', CLIENT_SECRET).update(data).digest();

function sign(payload) {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  return `${head}.${body}.${b64url(hmac(`${head}.${body}`))}`;
}

// verifyInput returns the input_token claims, or null when the token is not
// one the platform issued to this app for an order that can still be offered.
function verifyInput(token) {
  const [head, body, sig] = String(token || '').split('.');
  if (!head || !body || !sig) return null;
  const header = JSON.parse(Buffer.from(head, 'base64url').toString());
  const expected = hmac(`${head}.${body}`);
  const given = Buffer.from(sig, 'base64url');
  if (header.alg !== 'HS256' || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return null;
  }
  const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== INPUT_ISSUER || claims.aud !== CLIENT_ID || claims.typ !== INPUT_TYPE || !(claims.exp > now)) {
    return null;
  }
  return claims;
}

function offerFor(input) {
  // Your offer logic goes here: look at input.line_items, input.currency, input.locale ...
  if ((input.line_items || []).some(item => item.variant_id === VARIANT_ID)) return null;
  const now = Math.floor(Date.now() / 1000);
  return sign({
    iss: CLIENT_ID,
    sub: input.order_id,
    jti: crypto.randomUUID(),
    iat: now,
    exp: now + CHANGESET_TTL_SECONDS,
    changes: [{
      type: 'add_variant',
      variant_id: VARIANT_ID,
      quantity: 1,
      discount: { value_type: 'percentage', value: DISCOUNT_PERCENT, title: `${DISCOUNT_PERCENT}% off` },
    }],
  });
}

function send(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

const server = http.createServer((req, res) => {
  if (req.method !== 'POST' || req.url !== '/api/post-purchase/offer') return send(res, 404, { error: 'not_found' });
  let input;
  try {
    input = verifyInput((req.headers.authorization || '').replace(/^Bearer /, ''));
  } catch {
    input = null;
  }
  if (!input) return send(res, 401, { error: 'invalid_input_token' });
  const changesetToken = offerFor(input);
  // No offer for this order: the extension skips the page.
  if (!changesetToken) return send(res, 200, { offer: false });
  return send(res, 200, { offer: true, changesetToken });
});

if (require.main === module) {
  if (!CLIENT_ID || !CLIENT_SECRET || !VARIANT_ID) {
    console.error('Set SHOPLAZZA_CLIENT_ID, SHOPLAZZA_CLIENT_SECRET and OFFER_VARIANT_ID.');
    process.exit(1);
  }
  server.listen(PORT, () => console.log(`offer server on :${PORT}`));
}

module.exports = { server, sign, verifyInput };
