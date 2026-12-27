import MiniSearch from 'minisearch';
export function createSearch(docs) {
  const index = new MiniSearch({ fields: ['title', 'body'], searchOptions: { boost: { title: 3 }, fuzzy: 0.2, prefix: true } }); index.addAll(docs);
  return (query) => index.search(query).map((r) => r.id);
}
