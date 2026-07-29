import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { PUBLISHED_SPOKES, getGuide } from '@/data/guides';
import { getService } from '@/data/services';
import {
  PageHero,
  MatchCTA,
  FaqAccordion,
  Prose,
} from '@/components/page/blocks';
import { faqJsonLd, articleJsonLd, breadcrumbJsonLd } from '@/lib/seo';

function renderInline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\[([^\]]+)\]\(([^)]+)\)/g;
  let last = 0; let m: RegExpExecArray | null; let k = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const label = m[1]; const href = m[2];
    if (href.startsWith('/')) {
      out.push(<Link key={`il-${k++}`} href={href}>{label}</Link>);
    } else {
      out.push(<a key={`il-${k++}`} href={href} target="_blank" rel="noopener noreferrer">{label}</a>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export const revalidate = 300;

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return PUBLISHED_SPOKES().map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = getGuide((await params).slug);
  if (!g || g.draft || g.kind !== 'spoke') return { title: 'Guide not found' };
  return {
    title: g.metaTitle ?? g.title,
    description: g.description,
    alternates: { canonical: `/blog/${g.slug}` },
  };
}

export default async function BlogPost({ params }: Props) {
  const g = getGuide((await params).slug);
  if (!g || g.draft || g.kind !== 'spoke') notFound();

  const service = g.relatedService ? getService(g.relatedService) : undefined;
  const hub = g.hub ? getGuide(g.hub) : undefined;

  const path = `/blog/${g.slug}`;
  const breadcrumb = [
    { label: 'Career Guides', href: '/blog' },
    ...(hub && !hub.draft
      ? [{ label: hub.title, href: `/guides/${hub.slug}` }]
      : []),
    { label: g.title },
  ];

  return (
    <article className="shell py-10">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify([
            articleJsonLd({
              title: g.title,
              description: g.description,
              updated: g.updated,
              published: g.published,
              url: `https://accountants.co.ke${path}`,
              image: g.heroImage,
            }),
            faqJsonLd(g.faqs),
            breadcrumbJsonLd(breadcrumb, path),
          ]),
        }}
      />

      <PageHero
        breadcrumb={breadcrumb}
        title={g.title}
        lead={g.lead}
      />

      {g.sections.map((sec, i) => (
        <div key={sec.id}>
          <section id={sec.id} className="scroll-mt-28">
            <Prose>
              <h2>{sec.heading}</h2>
              {sec.body.map((p, j) => (
                <p key={j}>{renderInline(p)}</p>
              ))}
              {sec.qa?.flatMap((item, j) => [
                <h3 key={`q-${j}`}>{renderInline(item.q)}</h3>,
                <p key={`a-${j}`}>{renderInline(item.a)}</p>,
              ])}
              {sec.bullets && (
                <ul>
                  {sec.bullets.map((b) => (
                    <li key={b}>{renderInline(b)}</li>
                  ))}
                </ul>
              )}
            </Prose>
          </section>
          {i === 0 && (
            <div className="my-10">
              <MatchCTA
                title="Need a hand with this?"
                body="Tell us what you need and we'll get back to you. No charge to ask."
                points={['Free to ask', 'No obligation', 'Quick reply']}
                ctaLabel="Get in touch"
                matchService={service?.specialization ?? undefined}
                matchLabel={service?.name}
              />
            </div>
          )}
        </div>
      ))}

      <section id="faq" className="mt-12 scroll-mt-28">
        <h2 className="font-display text-2xl font-extrabold tracking-tight text-navy-900">
          Common Questions
        </h2>
        <div className="mt-5">
          <FaqAccordion items={g.faqs} />
        </div>
      </section>
    </article>
  );
}
