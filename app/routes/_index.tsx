import {Suspense, useEffect, useRef, useState} from 'react';
import {Await, Link, useLoaderData} from 'react-router';
import type {Route} from './+types/_index';
import type {RecommendedProductsQuery} from 'storefrontapi.generated';
import {FlowNarrativeLine} from '~/components/FlowNarrativeLine';
import {
  KineticCenterpiece,
  type MascotMood,
} from '~/components/KineticCenterpiece';
import {ProductFinderMatrix} from '~/components/ProductFinderMatrix';
import {DIVERSE_THEME_COLORS} from '~/lib/aureveTheme';

export const meta: Route.MetaFunction = () => {
  return [{title: 'AUREVÉ | Kinetic Studio & Storefront'}];
};

export async function loader(args: Route.LoaderArgs) {
  const deferredData = loadDeferredData(args);
  const criticalData = await loadCriticalData(args);
  return {...deferredData, ...criticalData};
}

async function loadCriticalData({context}: Route.LoaderArgs) {
  const featured = await context.storefront
    .query(FEATURED_COLLECTION_QUERY)
    .catch(() => ({collections: {nodes: []}}));

  return {
    isShopLinked: Boolean(context.env.PUBLIC_STORE_DOMAIN),
    featuredCollection: featured?.collections?.nodes?.[0] ?? null,
  };
}

function loadDeferredData({context}: Route.LoaderArgs) {
  const recommendedProducts = context.storefront
    .query(RECOMMENDED_PRODUCTS_QUERY)
    .catch((error: Error) => {
      console.error(error);
      return null;
    });

  return {
    recommendedProducts,
  };
}

interface RippleWave {
  id: number;
  x: number;
  y: number;
  color: string;
}

const CAPSULE_PRESS_ITEMS = [
  '01 · Aether Heavyweight Fleece',
  '02 · Kinetic Boxy Capsule',
  '03 · Chrome Studio Outerwear',
  '04 · 24-Frequency Dye Lab',
  '05 · Midnight Mesh Program',
  '06 · Neon Utility Hardware',
  '07 · Limited Archive Editions',
];

const CRAFT_SPECS = [
  '480 GSM Combed Loopback',
  'Enzyme Pigment Garment Wash',
  'Custom Woven Neck & Hem Labels',
  'Edge-Rendered on Shopify Oxygen',
  'Numbered Small-Batch Releases',
];

const ECOSYSTEM_PILLS = [
  {label: 'Instagram', to: '/collections/all'},
  {label: 'Lookbook', to: '/blogs/journal'},
  {label: 'Collections', to: '/collections'},
  {label: 'Drop Finder', to: '#findmyaureve', isHash: true},
];

export default function Homepage() {
  const data = useLoaderData<typeof loader>();
  const [colorIdx, setColorIdx] = useState(1); // #0f2350 deep navy initial SSR match
  const [mood, setMood] = useState<MascotMood>('dance');
  const [spinToken, setSpinToken] = useState(0);
  const [ripples, setRipples] = useState<RippleWave[]>([]);
  const [shoutText, setShoutText] = useState<string | null>(null);
  const [heroScrollProgress, setHeroScrollProgress] = useState(0);
  const [centerpieceVisible, setCenterpieceVisible] = useState(true);
  const heroRef = useRef<HTMLElement>(null);
  const rippleIdRef = useRef(0);

  useEffect(() => {
    let rafId = 0;

    const updateScroll = () => {
      const hero = heroRef.current;
      if (!hero) return;
      const rect = hero.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      const totalTravel = Math.max(1, hero.offsetHeight - vh);
      const traveled = Math.min(totalTravel, Math.max(0, -rect.top));
      const progress = traveled / totalTravel;
      setHeroScrollProgress(progress);
      setCenterpieceVisible(rect.bottom > vh * 0.42);
    };

    const onScroll = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateScroll);
    };

    updateScroll();
    window.addEventListener('scroll', onScroll, {passive: true});
    window.addEventListener('resize', onScroll, {passive: true});
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const triggerRippleAndShout = (
    originX: number,
    originY: number,
    text: string,
    advanceColor = true,
  ) => {
    const nextIdx = advanceColor
      ? (colorIdx + 1) % DIVERSE_THEME_COLORS.length
      : colorIdx;
    const nextColor = DIVERSE_THEME_COLORS[nextIdx];
    const id = ++rippleIdRef.current;

    if (advanceColor) setColorIdx(nextIdx);
    setRipples((prev) => [
      ...prev.slice(-3),
      {id, x: originX, y: originY, color: nextColor},
    ]);
    setShoutText(text);

    window.setTimeout(() => {
      setRipples((prev) => prev.filter((item) => item.id !== id));
    }, 760);
    window.setTimeout(() => {
      setShoutText(null);
    }, 820);
  };

  const handleMascotTap = (originX: number, originY: number) => {
    const nextMood: MascotMood =
      mood === 'dance' ? 'love' : mood === 'love' ? 'naughty' : 'dance';
    setMood(nextMood);
    if (nextMood === 'dance') {
      setSpinToken((t) => t + 1);
      triggerRippleAndShout(originX, originY, 'WEEE! 360°');
    } else if (nextMood === 'love') {
      triggerRippleAndShout(originX, originY, 'LOVE U! ♥');
    } else {
      triggerRippleAndShout(originX, originY, 'HEHE~ BLEH!');
    }
  };

  const handleFastSwipe = (originX: number, originY: number) => {
    triggerRippleAndShout(
      originX,
      originY,
      colorIdx % 2 === 0 ? 'WHAAAAT!?' : 'DROP SHIFT!',
    );
  };

  const handleSelectMood = (
    target: MascotMood | 'spin',
    e: React.MouseEvent<HTMLButtonElement>,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const ox = rect.left + rect.width / 2;
    const oy = rect.top + rect.height / 2;

    if (target === 'spin') {
      setSpinToken((t) => t + 1);
      triggerRippleAndShout(ox, oy, 'SPIN 360°!');
      return;
    }

    setMood(target);
    if (target === 'love') {
      triggerRippleAndShout(ox, oy, 'LOVE MODE ♥');
    } else if (target === 'naughty') {
      triggerRippleAndShout(ox, oy, 'NAUGHTY! :P');
    } else {
      triggerRippleAndShout(ox, oy, 'GROOVE!', false);
    }
  };

  const activeThemeColor = DIVERSE_THEME_COLORS[colorIdx];

  return (
    <div className="myshaky-home">
      {/* Hero & Scroll-Driven Obstacle-Avoidance Narrative */}
      <section
        id="aureve-hero"
        ref={heroRef}
        className="shaky-hero-stage"
        style={{backgroundColor: activeThemeColor}}
      >
        <div aria-hidden="true" className="shaky-spotlight" />

        {ripples.map((wave) => (
          <div
            key={wave.id}
            aria-hidden="true"
            className="shaky-color-ripple"
            style={{
              left: `${wave.x}px`,
              top: `${wave.y}px`,
              backgroundColor: wave.color,
            }}
          />
        ))}

        {shoutText && (
          <div aria-hidden="true" className="shaky-comic-pop">
            {shoutText}
          </div>
        )}

        <KineticCenterpiece
          accentColor={activeThemeColor}
          scrollProgress={heroScrollProgress}
          visible={centerpieceVisible}
          mood={mood}
          spinToken={spinToken}
          onMascotTap={handleMascotTap}
          onFastSwipe={handleFastSwipe}
        />

        <div className="shaky-hero-hint" role="group" aria-label="Mascot mood controls">
          <button
            type="button"
            className={`shaky-mood-btn ${mood === 'dance' ? 'is-active' : ''}`}
            onClick={(e) => handleSelectMood('dance', e)}
          >
            Dance
          </button>
          <button
            type="button"
            className="shaky-mood-btn"
            onClick={(e) => handleSelectMood('spin', e)}
          >
            360° Spin
          </button>
          <button
            type="button"
            className={`shaky-mood-btn ${mood === 'love' ? 'is-love-active' : ''}`}
            onClick={(e) => handleSelectMood('love', e)}
          >
            Love ♥
          </button>
          <button
            type="button"
            className={`shaky-mood-btn ${mood === 'naughty' ? 'is-naughty-active' : ''}`}
            onClick={(e) => handleSelectMood('naughty', e)}
          >
            Naughty :P
          </button>
        </div>

        {/* Scroll-Driven Narrative Blocks */}
        <div id="aureve-story" className="flow-narrative-container">
          {/* Block 1 (01 // THE SPARK, left column, right-aligned) */}
          <div className="w-full sm:w-[340px] self-start sm:text-right space-y-3">
            <div className="text-[11px] font-bold tracking-[2.5px] uppercase text-[#00f0ff]">
              01 // THE SPARK
            </div>
            <div className="text-[15px] leading-[1.55] font-bold text-white/95 space-y-1">
              <FlowNarrativeLine direction="left" maxShift={170}>
                Born from late-night studio cuts,
              </FlowNarrativeLine>
              <FlowNarrativeLine direction="left" maxShift={170}>
                bold pigment washes, and motion
              </FlowNarrativeLine>
              <FlowNarrativeLine direction="left" maxShift={170}>
                that refuses to sit still on screen.
              </FlowNarrativeLine>
              <FlowNarrativeLine
                direction="left"
                maxShift={170}
                className="text-[#ffe600] text-lg font-extrabold pt-1"
              >
                Whaaaat!?
              </FlowNarrativeLine>
            </div>
          </div>

          {/* Block 2 (02 // 24 FREQUENCIES, right column, left-aligned) */}
          <div className="w-full sm:w-[340px] self-end text-left space-y-3">
            <div className="text-[11px] font-bold tracking-[2.5px] uppercase text-[#00f0ff]">
              02 // 24 FREQUENCIES
            </div>
            <div className="text-[15px] leading-[1.55] font-bold text-white/95 space-y-1">
              <FlowNarrativeLine direction="right" maxShift={170}>
                Every capsule maps to 24 Color
              </FlowNarrativeLine>
              <FlowNarrativeLine direction="right" maxShift={170}>
                Frequencies — heavyweight silhouettes
              </FlowNarrativeLine>
              <FlowNarrativeLine direction="right" maxShift={170}>
                tuned for kinetic movement and
              </FlowNarrativeLine>
              <FlowNarrativeLine direction="right" maxShift={170}>
                everyday streetwear presence.
              </FlowNarrativeLine>
            </div>
          </div>

          {/* Block 3A & 3B Split Wings flanking the centerpiece */}
          <div className="flow-split-wings">
            <div className="sm:text-right space-y-3">
              <div className="text-[11px] font-bold tracking-[2.5px] uppercase text-white/70">
                FEATURED CAPSULES
              </div>
              <ul className="space-y-2 text-[12.5px] font-bold text-white/90">
                {CAPSULE_PRESS_ITEMS.map((item) => (
                  <li key={item}>
                    <FlowNarrativeLine direction="left" maxShift={135}>
                      {item}
                    </FlowNarrativeLine>
                  </li>
                ))}
              </ul>
            </div>

            <div className="text-left space-y-3">
              <div className="text-[11px] font-bold tracking-[2.5px] uppercase text-white/70">
                CRAFT &amp; STANDARDS
              </div>
              <ul className="space-y-2 text-[12.5px] font-bold text-white/90">
                {CRAFT_SPECS.map((item) => (
                  <li key={item}>
                    <FlowNarrativeLine direction="right" maxShift={135}>
                      {item}
                    </FlowNarrativeLine>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Block 4 (CONNECT & ECOSYSTEM, centered static block) */}
          <div className="text-center space-y-6 pt-8 pb-6">
            <div className="text-[11px] font-bold tracking-[2.5px] uppercase text-white/75">
              CONNECT &amp; ECOSYSTEM
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {ECOSYSTEM_PILLS.map((pill) =>
                pill.isHash ? (
                  <a
                    key={pill.label}
                    href={pill.to}
                    className="shaky-ecosystem-pill"
                  >
                    {pill.label}
                  </a>
                ) : (
                  <Link
                    key={pill.label}
                    to={pill.to}
                    prefetch="intent"
                    className="shaky-ecosystem-pill"
                  >
                    {pill.label}
                  </Link>
                ),
              )}
            </div>

            {data.featuredCollection && (
              <div>
                <Link
                  to={`/collections/${data.featuredCollection.handle}`}
                  prefetch="intent"
                  className="shaky-cyan-link inline-flex items-center gap-2 text-xs font-bold tracking-[1.8px] uppercase"
                >
                  Featured Drop: {data.featuredCollection.title} →
                </Link>
              </div>
            )}

            <h2 className="shaky-manifesto-title">
              AUREVÉ moving, wear it now!
            </h2>
          </div>
        </div>
      </section>

      {/* Dark Interactive Realm + Pink Reveal Matrix + Footer */}
      <Suspense fallback={<ProductFinderMatrix products={[]} />}>
        <Await
          resolve={data.recommendedProducts}
          errorElement={<ProductFinderMatrix products={[]} />}
        >
          {(response: RecommendedProductsQuery | null) => (
            <ProductFinderMatrix
              products={response?.products?.nodes ?? []}
            />
          )}
        </Await>
      </Suspense>
    </div>
  );
}

const FEATURED_COLLECTION_QUERY = `#graphql
  fragment FeaturedCollection on Collection {
    id
    title
    image {
      id
      url
      altText
      width
      height
    }
    handle
  }
  query FeaturedCollection($country: CountryCode, $language: LanguageCode)
    @inContext(country: $country, language: $language) {
    collections(first: 1, sortKey: UPDATED_AT, reverse: true) {
      nodes {
        ...FeaturedCollection
      }
    }
  }
` as const;

const RECOMMENDED_PRODUCTS_QUERY = `#graphql
  fragment RecommendedProduct on Product {
    id
    title
    handle
    priceRange {
      minVariantPrice {
        amount
        currencyCode
      }
    }
    featuredImage {
      id
      url
      altText
      width
      height
    }
  }
  query RecommendedProducts ($country: CountryCode, $language: LanguageCode)
    @inContext(country: $country, language: $language) {
    products(first: 15, sortKey: UPDATED_AT, reverse: true) {
      nodes {
        ...RecommendedProduct
      }
    }
  }
` as const;
