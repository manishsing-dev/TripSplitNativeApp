import { QueryClient, type QueryClientConfig } from '@tanstack/react-query';

const clients = new Set<QueryClient>();

// Some hooks specify their own cache lifetime, overriding the test defaults.
afterAll(() => {
  for (const client of clients) client.clear();
  clients.clear();
});

export function createTestQueryClient(config: QueryClientConfig = {}) {
  const defaults = config.defaultOptions;
  const client = new QueryClient({
    ...config,
    defaultOptions: {
      ...defaults,
      queries: { gcTime: Infinity, ...defaults?.queries },
      mutations: { gcTime: Infinity, ...defaults?.mutations },
    },
  });
  clients.add(client);
  return client;
}
