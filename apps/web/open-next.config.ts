import { defineCloudflareConfig } from '@opennextjs/cloudflare';

// Default OpenNext setup: no incremental cache, no R2. Pages are rendered by one Worker.
export default defineCloudflareConfig({});
