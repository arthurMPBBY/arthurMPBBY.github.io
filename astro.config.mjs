import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://arthurmpbby.github.io',
  // Endereços do site antigo que ainda circulam em links.
  redirects: { '/dist': '/', '/2': '/' },
  devToolbar: { enabled: false },
});
