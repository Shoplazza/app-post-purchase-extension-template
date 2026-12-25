// The post-purchase page provides React as window.React. Don't install or import
// the react package: the page renders this component with its own copy.
const React = window.React;
const { useState } = React;

const styles = `
  .pp-offer { max-width: 480px; margin: 40px auto; padding: 24px; text-align: center; }
  .pp-image { max-width: 100%; }
  .pp-buy, .pp-skip { display: block; width: 100%; margin-top: 12px; padding: 12px; border-radius: 4px; font-size: 16px; cursor: pointer; }
  .pp-buy { border: none; background: #000; color: #fff; }
  .pp-buy:disabled { opacity: 0.5; cursor: default; }
  .pp-skip { border: 1px solid #ccc; background: #fff; color: #000; }
  .pp-message { color: #c00; }
`;

function goToThankyouPage() {
  window.CheckoutAPI.step.goToThankyouPage();
}

export default function App() {
  // data returned by shouldRedirect, plus postPurchase filled by the platform:
  // { status, total, currency, expiresAt, serverTime, product, price }
  const data = window.CheckoutAPI.extension.getPageData() || {};
  const info = data.postPurchase || {};
  const product = info.product || {};
  const price = info.price || {};

  const [total, setTotal] = useState({ currency: info.currency, amount: info.total });
  // Set after price_changed: buying again confirms the new amount.
  const [expectedTotal, setExpectedTotal] = useState();
  const [message, setMessage] = useState(price.discountTitle || '');
  const [buying, setBuying] = useState(false);

  async function buy() {
    setBuying(true);
    try {
      const result = await window.CheckoutAPI.postPurchase.applyChangeset(
        expectedTotal ? { expectedTotal } : undefined
      );
      // processed: added to the order. processing: still charging, the order page shows the result.
      if (result.status === 'processed' || result.status === 'processing') {
        goToThankyouPage();
        return;
      }
      const errors = result.errors || [];
      if (errors.some(e => e.code === 'price_changed') && result.price) {
        setExpectedTotal(result.price.total);
        setTotal({ currency: result.price.currency, amount: result.price.total });
        setMessage('The price has changed. Tap again to confirm.');
      } else {
        setMessage((errors[0] && errors[0].message) || 'This offer is no longer available.');
      }
    } catch (e) {
      setMessage('Something went wrong. Please try again.');
    }
    setBuying(false);
  }

  return (
    <div className="pp-offer">
      <style>{styles}</style>
      <h2 className="pp-title">{[product.title, product.variantTitle].filter(Boolean).join(' - ')}</h2>
      {product.image && <img className="pp-image" src={product.image} alt="" />}
      <p className="pp-price">{[total.currency, total.amount].filter(Boolean).join(' ')}</p>
      {message && <p className="pp-message">{message}</p>}
      <button type="button" className="pp-buy" disabled={buying} onClick={buy}>
        Add to my order
      </button>
      <button type="button" className="pp-skip" onClick={goToThankyouPage}>
        No thanks
      </button>
    </div>
  );
}
