import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'wxt';

const KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAyT3r1o07LyQCqUkjAOrG+f1PJ59Rsga6c5nqsztCsorzkeIFfCsB8S8ugR1OduGCCcUE03y1otgUCAB+vPXrnMvVVg5GVFKwbLKf593F1VpvNjn8a+akKrRU138R5OyhL5fh4JgWLBKc2arOlrh1PECgLrZCyHm/fvVa++jvpESLAZe9Ub6OvORzyE+Z/LdQIUWh4zkvrbzhux+3xvqxRslfcgUfBhiPZz+92YO20l1lwjKY3va71B623yLKNZ3AQhcyExRKQ3EXP45CXfFVvC34Yoyb67fJQkReeCahD2aPhOGMn2KJbjL+fZIgGhGqBD7pbshqW4CYF8+/uFCEXwIDAQAB';

const THIS_COMPUTER = ['http://127.0.0.1', 'http://localhost'];

const firefox = {
  browser_specific_settings: {
    gecko: {
      data_collection_permissions: { required: ['websiteContent'] },
      id: 'lab@scalzulli.com',
      strict_min_version: '162.0',
    },
  },
};

const chrome = { key: KEY, minimum_chrome_version: '126' };

export default defineConfig({
  imports: false,
  manifest: ({ browser }) => ({
    action: { default_title: 'Lab' },
    commands: {
      _execute_action: { suggested_key: { default: 'Alt+Shift+L' } },
      'add-page': {
        description: 'Add this page to your message',
        suggested_key: { default: 'Alt+Shift+A' },
      },
    },
    content_security_policy: {
      extension_pages: `script-src 'self'; object-src 'self'; frame-src https: ${THIS_COMPUTER.map((origin) => `${origin}:*`).join(' ')}`,
    },
    description: 'Your Lab, beside every page.',
    name: 'Lab',
    omnibox: { keyword: 'lab' },
    optional_host_permissions: ['<all_urls>'],
    ...(process.env.LAB_VERSION && { version: process.env.LAB_VERSION }),
    permissions: [
      'activeTab',
      'alarms',
      'contextMenus',
      'scripting',
      'storage',
    ],
    ...(browser === 'firefox' ? firefox : chrome),
  }),
  manifestVersion: 3,
  modules: ['@wxt-dev/module-react'],
  outDir: 'dist',
  srcDir: 'src',
  vite: () => ({ plugins: [tailwindcss()] }),
  zip: { artifactTemplate: 'lab-{{version}}-{{browser}}.zip' },
});
