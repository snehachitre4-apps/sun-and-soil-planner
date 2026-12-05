import adapter from '@sveltejs/adapter-node';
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
        adapter: adapter(),
        // SvelteKit adds hashes or nonces for its own inline scripts, so no script needs 'unsafe-inline'.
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
            'form-action': ['self'],
            'frame-ancestors': ['none']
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
