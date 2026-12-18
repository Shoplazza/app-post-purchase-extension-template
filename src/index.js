import { extend } from 'shoplazza-extension-ui';
import index from './index.html';

function App() {
  return index;
}

// A full-page extension: it replaces the post-purchase page content.
extend({
  extensionPoint: 'Checkout::Page::Render',
  component: App()
});
