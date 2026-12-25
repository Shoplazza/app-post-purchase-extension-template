import { extend } from 'shoplazza-extension-ui';
import App from './App.jsx';

// A full-page extension: the post-purchase page renders App in place of its own content.
extend({
  extensionPoint: 'Checkout::Page::Render',
  component: App
});
