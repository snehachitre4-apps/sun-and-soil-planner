import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // Read the repo-root .env so the web app and the API agree on ports.
  const env = loadEnv(mode, '../..', '');
  const apiPort = env.API_PORT ?? '3001';

  return {
    plugins: [
      sveltekit({
        compilerOptions: {
          // Runes mode for our code; libraries decide for themselves.
          runes: ({ filename }) =>
            filename.split(/[/\\]/).includes('node_modules') ? undefined : true
        },
        // A plain folder of files (apps/web/build) for a free static host; every address gets index.html.
        adapter: adapter({ fallback: 'index.html' }),
        // SvelteKit adds a <meta> policy with hashes for its own inline scripts, so no script needs 'unsafe-inline'.
        // Styles allow inline because Svelte sets style attributes (bed drawing sizes, colours).
        csp: {
          mode: 'auto',
          directives: {
            'default-src': ['self'],
            'script-src': ['self'],
            'style-src': ['self', 'unsafe-inline'],
            'img-src': ['self', 'data:', 'blob:'],
            'font-src': ['self'],
            'connect-src': ['self'],
            'manifest-src': ['self'],
            'worker-src': ['self'],
            'object-src': ['none'],
            'base-uri': ['self'],
            'form-action': ['self']
            // frame-ancestors can't go in a <meta> policy; X-Frame-Options: DENY is sent as a header instead.
          }
        }
      })
    ],
    server: {
      port: Number(env.WEB_PORT ?? 5173),
      strictPort: true,
      // In development, /api/* goes to the Fastify server, so no CORS is needed.
      proxy: {
        '/api': `http://127.0.0.1:${apiPort}`
      }
    }
  };
});
