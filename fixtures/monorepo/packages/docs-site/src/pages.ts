export interface DocPage {
  slug: string;
  title: string;
  summary: string;
}

export function buildDocsNav(pages: DocPage[]): string[] {
  return pages.map((page) => `[${page.title}](#${page.slug})`);
}
