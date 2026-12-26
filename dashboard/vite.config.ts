import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { sentryVitePlugin } from '@sentry/vite-plugin';

// With a token (set in Render only) the build sends its source maps to Sentry, so that errors there show
// the real code, and deletes them: visitors never get them.
const authToken = process.env.SENTRY_AUTH_TOKEN;

export default defineConfig({
  build: { sourcemap: authToken ? 'hidden' : false },
  plugins: [
    react(),
    tailwindcss(),
    ...(authToken
      ? [sentryVitePlugin({ org: 'etcomp', project: 'lostfound-dashboard', authToken, telemetry: false, sourcemaps: { filesToDeleteAfterUpload: ['dist/**/*.map'] } })]
      : []),
  ],
  server: { port: 5173 },
});
