import { defineConfig, minimal2023Preset as preset } from '@vite-pwa/assets-generator/config';

// Regenerate the PNG icons from public/icon.svg with: npx pwa-assets-generator
// Maskable and Apple icons get the app's dark ground instead of white padding.
const ground = { background: '#0d1117' };

export default defineConfig({
  preset: {
    ...preset,
    maskable: { ...preset.maskable, resizeOptions: ground },
    apple: { ...preset.apple, resizeOptions: ground },
  },
  images: ['public/icon.svg'],
});
