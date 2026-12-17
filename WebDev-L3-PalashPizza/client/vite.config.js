import { defineConfig } from 'vite';

export default defineConfig({
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    hmr: {
      host: '127.0.0.1',
    },
  },

  plugins: [{
    name: 'strip-client-only-rsc-directives',
    enforce: 'pre',
    transform(code, id) {
      if (!/node_modules[\\/]/.test(id)) return null;

      const cleanCode = code.replace(/^\s*["']use client["'];\s*/m, '');

      return cleanCode === code ? null : { code: cleanCode, map: null };
    },
  }],
});