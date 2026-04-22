import type { NewsArticle } from '@/types/todo';

const DEFAULT_RSS_FEEDS = [
  { source: 'BBC World', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', category: 'mundo' },
  { source: 'The Verge', url: 'https://www.theverge.com/rss/index.xml', category: 'tecnologia' },
  { source: 'Reuters World', url: 'https://feeds.reuters.com/Reuters/worldNews', category: 'negocios' },
  { source: 'ScienceDaily', url: 'https://www.sciencedaily.com/rss/top/science.xml', category: 'ciencia' },
];

const stripHtml = (value: string) => value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

const summarize = (value: string, fallback: string) => {
  const clean = stripHtml(value || fallback);
  return clean.length > 220 ? `${clean.slice(0, 217)}...` : clean;
};

export const fetchRssArticles = async (favoriteTopics: string[] = []): Promise<NewsArticle[]> => {
  const responses = await Promise.allSettled(
    DEFAULT_RSS_FEEDS.map(async feed => {
      const endpoint = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent(feed.url)}`;
      const response = await fetch(endpoint);
      if (!response.ok) {
        throw new Error(`RSS fetch failed for ${feed.source}`);
      }

      const payload = await response.json() as {
        items?: Array<{
          title?: string;
          description?: string;
          pubDate?: string;
          link?: string;
          author?: string;
          thumbnail?: string;
          categories?: string[];
        }>;
      };

      return (payload.items || []).slice(0, 5).map((item, index) => ({
        id: `${feed.source.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${index}_${item.pubDate || 'now'}`,
        title: item.title || `${feed.source} update`,
        summary: summarize(item.description || '', item.title || ''),
        source: feed.source,
        url: item.link || feed.url,
        publishedAt: item.pubDate ? new Date(item.pubDate) : new Date(),
        category: item.categories?.[0]?.toLowerCase() || feed.category,
        imageUrl: item.thumbnail || undefined,
      } satisfies NewsArticle));
    })
  );

  const articles = responses
    .flatMap(result => (result.status === 'fulfilled' ? result.value : []))
    .sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());

  if (favoriteTopics.length === 0) {
    return articles;
  }

  const normalizedTopics = favoriteTopics.map(topic => topic.toLowerCase());
  const prioritized = [...articles].sort((a, b) => {
    const aScore = normalizedTopics.some(topic => a.title.toLowerCase().includes(topic) || (a.category || '').includes(topic)) ? 1 : 0;
    const bScore = normalizedTopics.some(topic => b.title.toLowerCase().includes(topic) || (b.category || '').includes(topic)) ? 1 : 0;
    return bScore - aScore;
  });

  return prioritized;
};
