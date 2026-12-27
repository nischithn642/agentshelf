import MiniSearch from 'minisearch';

const TITLE_BOOST = Number(process.env.SEARCH_TITLE_BOOST) || 3;
// Fraction of term length allowed as edit distance (e.g. 0.2 -> 1 typo per 5 chars).
const FUZZY = Number(process.env.SEARCH_FUZZY) || 0.2;
const MAX_EDIT_DISTANCE = 2;

// Strip accents so "café" matches "cafe".
const normalize = (term) =>
  term.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();

export function createSearch(docs) {
  const index = new MiniSearch({
    idField: '__key',
    fields: ['title', 'body'],
    storeFields: ['id'],
    processTerm: (term) => normalize(term) || null,
    searchOptions: {
      boost: { title: TITLE_BOOST },
      prefix: (term) => term.length >= 3,
      fuzzy: (term) => (term.length >= 4 ? FUZZY : false),
      maxFuzzy: MAX_EDIT_DISTANCE,
      combineWith: 'OR',
    },
  });

  index.addAll(
    (docs ?? []).map((doc, i) => ({
      __key: i,
      id: doc.id,
      title: doc.title ?? '',
      body: doc.body ?? '',
    })),
  );

  return function search(query) {
    if (typeof query !== 'string' || !query.trim()) return [];
    const seen = new Set();
    const ids = [];
    for (const { id } of index.search(query)) {
      if (!seen.has(id)) {
        seen.add(id);
        ids.push(id);
      }
    }
    return ids;
  };
}
