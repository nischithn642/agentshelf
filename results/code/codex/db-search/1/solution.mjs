function tokenize(text) {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/\p{M}/gu, '')
    .match(/[\p{L}\p{N}]+/gu) ?? [];
}

function editDistance(a, b, limit) {
  if (Math.abs(a.length - b.length) > limit) return limit + 1;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  let beforePrevious;

  for (let i = 1; i <= a.length; i++) {
    const current = new Array(b.length + 1).fill(limit + 1);
    current[0] = i;
    const start = Math.max(1, i - limit);
    const end = Math.min(b.length, i + limit);
    for (let j = start; j <= end; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        current[j] = Math.min(current[j], beforePrevious[j - 2] + 1);
      }
    }
    beforePrevious = previous;
    previous = current;
  }
  return previous[b.length];
}

export function createSearch(docs) {
  if (!Array.isArray(docs)) throw new TypeError('docs must be an array');

  const ids = [];
  const seen = new Set();
  const index = new Map();
  const lengths = new Map();

  for (const doc of docs) {
    if (!doc || !Object.hasOwn(doc, 'id') || doc.id == null ||
        typeof doc.title !== 'string' || typeof doc.body !== 'string') {
      throw new TypeError('Each document must have an id and string title and body');
    }
    if (seen.has(doc.id)) throw new TypeError('Document ids must be unique');
    seen.add(doc.id);
    const position = ids.length;
    ids.push(doc.id);

    for (const [field, weight] of [['title', 4], ['body', 1]]) {
      const counts = new Map();
      for (const token of tokenize(doc[field])) {
        counts.set(token, (counts.get(token) ?? 0) + 1);
      }
      for (const [token, count] of counts) {
        let entry = index.get(token);
        if (!entry) {
          const characters = Array.from(token);
          entry = { characters, postings: new Map() };
          index.set(token, entry);
          let bucket = lengths.get(characters.length);
          if (!bucket) lengths.set(characters.length, bucket = []);
          bucket.push(entry);
        }
        const score = weight * (1 + 0.5 * (1 - 1 / count));
        entry.postings.set(position, (entry.postings.get(position) ?? 0) + score);
      }
    }
  }

  return function search(query) {
    if (typeof query !== 'string') throw new TypeError('query must be a string');
    const terms = [...new Set(tokenize(query))];
    if (!terms.length) return [];
    const results = new Map();

    for (const term of terms) {
      const characters = Array.from(term);
      const limit = characters.length <= 2 ? 0 : characters.length <= 5 ? 1 : 2;
      const matches = new Map();

      const collect = (entry, quality) => {
        for (const [position, weight] of entry.postings) {
          matches.set(position, Math.max(matches.get(position) ?? 0, weight * quality));
        }
      };

      const exact = index.get(term);
      if (exact) collect(exact, 1);
      if (limit > 0) {
        for (let length = characters.length - limit; length <= characters.length + limit; length++) {
          for (const entry of lengths.get(length) ?? []) {
            if (entry === exact) continue;
            const distance = editDistance(characters, entry.characters, limit);
            if (distance <= limit) collect(entry, 0.6 ** distance);
          }
        }
      }

      for (const [position, score] of matches) {
        let result = results.get(position);
        if (!result) results.set(position, result = { position, coverage: 0, score: 0 });
        result.coverage++;
        result.score += score;
      }
    }

    return [...results.values()]
      .sort((a, b) => b.coverage - a.coverage || b.score - a.score || a.position - b.position)
      .map(({ position }) => ids[position]);
  };
}
