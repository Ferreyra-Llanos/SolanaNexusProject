export const STORE_SEARCH_EVENT = 'vertice:store-search';

export function syncStoreSearch(query: string) {
  window.dispatchEvent(new CustomEvent<string>(STORE_SEARCH_EVENT, { detail: query }));
}
