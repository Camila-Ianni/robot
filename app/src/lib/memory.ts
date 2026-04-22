import type { MemoryFact } from '@/types/todo';

const tokenize = (value: string) =>
  value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);

export const findRelevantMemoryFacts = (facts: MemoryFact[], transcript: string, limit = 5) => {
  const queryTokens = new Set(tokenize(transcript));
  if (queryTokens.size === 0) return [];

  return [...facts]
    .map(fact => {
      const haystack = new Set([
        ...tokenize(fact.content),
        ...fact.tags.flatMap(tokenize),
        fact.kind.toLowerCase(),
      ]);

      let score = fact.confidence;
      for (const token of queryTokens) {
        if (haystack.has(token)) score += 1;
      }

      return { fact, score };
    })
    .filter(item => item.score > item.fact.confidence)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(item => item.fact);
};

export const buildMemoryRecap = (facts: MemoryFact[]) => {
  if (facts.length === 0) {
    return 'No tengo memoria relevante guardada todavia.';
  }

  return facts
    .slice(0, 3)
    .map(fact => `${fact.content} (${fact.kind})`)
    .join('; ');
};
