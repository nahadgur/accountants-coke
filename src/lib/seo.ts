import 'server-only';
import { queryDirectory } from '@/lib/directory';
import type { Specialization, DirectoryProfile } from '@/lib/types';

/** Live, premium-first pros for a service's specialization. */
export async function getServicePros(
  specialization: Specialization | null,
  limit = 6,
): Promise<DirectoryProfile[]> {
  if (!specialization) return [];
  const { profiles } = await queryDirectory({
    q: null,
    location: null,
    town: null,
    specialization,
    certification: null,
    page: 1,
  });
  return profiles.slice(0, limit);
}

/** FAQPage structured data for rich results. */
export function faqJsonLd(faqs: { q: string; a: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqs.map((f) => ({
      '@type': 'Question',
      name: f.q,
      acceptedAnswer: { '@type': 'Answer', text: f.a },
    })),
  };
}

const SITE_URL = 'https://accountants.co.ke';

/** Absolute-ise a site-relative path for structured data. */
function abs(path: string): string {
  return path.startsWith('http') ? path : `${SITE_URL}${path}`;
}

/**
 * Article structured data for guides.
 *
 * `author` points at the Organization node declared in the root layout — the
 * site has no per-article human bylines yet. A named person with a credential
 * (CPA-K / ACCA) would be a materially stronger E-E-A-T signal; swap this for a
 * Person node once real authors exist.
 *
 * `datePublished` falls back to `updated` when a guide has no recorded
 * publication date, so it never claims a date we cannot evidence.
 */
export function articleJsonLd(opts: {
  title: string;
  description: string;
  updated: string;
  published?: string;
  url: string;
  image?: string;
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: opts.title,
    description: opts.description,
    datePublished: opts.published ?? opts.updated,
    dateModified: opts.updated,
    mainEntityOfPage: { '@type': 'WebPage', '@id': opts.url },
    inLanguage: 'en-KE',
    image: abs(opts.image ?? '/opengraph-image'),
    author: { '@id': `${SITE_URL}/#org` },
    publisher: {
      '@type': 'Organization',
      '@id': `${SITE_URL}/#org`,
      name: 'Accountants.co.ke',
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_URL}/icon.png`,
      },
    },
  };
}

/**
 * BreadcrumbList structured data. Takes the same crumb array the visual
 * `<Breadcrumbs>` component renders, so the markup and the page can never
 * disagree. The final crumb is the current page and carries no href.
 */
export function breadcrumbJsonLd(
  crumbs: { label: string; href?: string }[],
  currentUrl: string,
) {
  const items = [{ label: 'Home', href: '/' }, ...crumbs];
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((c, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: c.label,
      item: c.href ? abs(c.href) : abs(currentUrl),
    })),
  };
}
