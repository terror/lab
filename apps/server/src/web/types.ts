export type WebRecency = 'day' | 'month' | 'week' | 'year';

export type WebImage = { alt: string; url: string };

export type WebPage = {
  images: WebImage[];
  text: string;
  title: string;
  url: string;
};

export type WebResult = {
  image: string | null;
  published: string | null;
  snippet: string;
  title: string;
  url: string;
};

export type PageOptions = {
  fresh?: boolean;
  images?: boolean;
  links?: boolean;
  url: string;
};

export type SearchOptions = {
  domains?: string[];
  limit?: number;
  query: string;
  recency?: WebRecency;
};
