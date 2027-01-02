export const PAGE_IMAGES = 30;

export const PAGE_FRAMES = 5;

export type WebRecency = 'day' | 'month' | 'week' | 'year';

export type WebImage = { alt: string; url: string };

export type WebPage = {
  frames?: string[];
  images: WebImage[];
  text: string;
  title: string;
  url: string;
};

export type UnparsedPage = {
  html: string;
  images?: boolean;
  links?: boolean;
  url: string;
};

export type ParsedPage = Required<
  Pick<WebPage, 'frames' | 'images' | 'text' | 'title'>
>;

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
