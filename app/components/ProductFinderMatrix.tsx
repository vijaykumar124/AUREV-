import {Image, Money} from '@shopify/hydrogen';
import {useEffect, useMemo, useRef, useState} from 'react';
import {Link} from 'react-router';
import type {RecommendedProductFragment} from 'storefrontapi.generated';
import {
  DEMO_MATRIX_ITEMS,
  DIVERSE_THEME_COLORS,
  getSeededRotationOffset,
  isValidDayMonth,
  MATRIX_TILE_COLORS,
  type DemoMatrixItem,
} from '~/lib/aureveTheme';

interface ProductFinderMatrixProps {
  products: RecommendedProductFragment[];
}

interface TrailItem {
  id: number;
  x: number;
  y: number;
  color: string;
}

const PRESET_DATES = [
  {label: '15 / 08 · Neon Drop', day: '15', month: '08'},
  {label: '01 / 04 · Midnight', day: '01', month: '04'},
  {label: '24 / 12 · Archive', day: '24', month: '12'},
] as const;

export function ProductFinderMatrix({products}: ProductFinderMatrixProps) {
  const [day, setDay] = useState('15');
  const [month, setMonth] = useState('08');
  const [errorMsg, setErrorMsg] = useState('');
  const [revealedOffset, setRevealedOffset] = useState<number | null>(0);
  const [revealedDateLabel, setRevealedDateLabel] = useState('15/08');
  const [legalOpen, setLegalOpen] = useState(false);
  const [trails, setTrails] = useState<TrailItem[]>([]);

  const realmRef = useRef<HTMLElement>(null);
  const lastTrailRef = useRef<{x: number; y: number; time: number}>({
    x: 0,
    y: 0,
    time: 0,
  });
  const trailCounterRef = useRef(0);

  useEffect(() => {
    if (!legalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLegalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [legalOpen]);

  const handleRealmMouseMove = (e: React.MouseEvent<HTMLElement>) => {
    const realm = realmRef.current;
    if (!realm) return;
    const now = performance.now();
    const dx = e.clientX - lastTrailRef.current.x;
    const dy = e.clientY - lastTrailRef.current.y;
    if (now - lastTrailRef.current.time < 65 || Math.hypot(dx, dy) < 42) {
      return;
    }

    const rect = realm.getBoundingClientRect();
    const id = ++trailCounterRef.current;
    const color =
      DIVERSE_THEME_COLORS[id % DIVERSE_THEME_COLORS.length];

    lastTrailRef.current = {x: e.clientX, y: e.clientY, time: now};
    setTrails((prev) => [
      ...prev.slice(-10),
      {
        id,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
        color,
      },
    ]);

    window.setTimeout(() => {
      setTrails((prev) => prev.filter((item) => item.id !== id));
    }, 850);
  };

  const dayNum = Number.parseInt(day, 10);
  const monthNum = Number.parseInt(month, 10);
  const canSubmit = day.trim().length > 0 && month.trim().length > 0;

  const revealForDate = (targetDay: string, targetMonth: string) => {
    const d = Number.parseInt(targetDay, 10);
    const m = Number.parseInt(targetMonth, 10);

    if (!isValidDayMonth(d, m)) {
      setErrorMsg("Oops! This date doesn't exist.");
      return;
    }

    setErrorMsg('');
    setRevealedOffset(getSeededRotationOffset(d, m));
    setRevealedDateLabel(
      `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    revealForDate(day, month);
  };

  const matrixCards = useMemo(() => {
    const offset = revealedOffset ?? 0;
    const total = 15;
    const cards: Array<
      | {
          slotKey: string;
          kind: 'shopify';
          product: RecommendedProductFragment;
          tileColor: string;
          code: string;
        }
      | {slotKey: string; kind: 'demo'; item: DemoMatrixItem}
    > = [];

    for (let i = 0; i < total; i++) {
      const idx = (i + offset) % total;
      const shopifyProduct =
        products.length > 0 ? products[(i + offset) % products.length] : null;

      if (shopifyProduct && i < products.length) {
        cards.push({
          slotKey: `shopify-${shopifyProduct.id}-slot-${i}`,
          kind: 'shopify',
          product: shopifyProduct,
          tileColor: MATRIX_TILE_COLORS[idx % MATRIX_TILE_COLORS.length],
          code: `AUREVÉ #${(idx + 1) * 108}`,
        });
      } else {
        cards.push({
          slotKey: `demo-${DEMO_MATRIX_ITEMS[idx].id}-slot-${i}`,
          kind: 'demo',
          item: DEMO_MATRIX_ITEMS[idx],
        });
      }
    }
    return cards;
  }, [products, revealedOffset]);

  return (
    <>
      <section
        id="findmyaureve"
        ref={realmRef}
        onMouseMove={handleRealmMouseMove}
        className="dark-interactive-realm"
      >
        <div aria-hidden="true" className="mouse-trail-layer">
          {trails.map((trail) => (
            <div
              key={trail.id}
              className="trail-card flex items-center justify-center"
              style={{
                left: `${trail.x}px`,
                top: `${trail.y}px`,
                backgroundColor: trail.color,
              }}
            >
              <span className="text-[10px] font-extrabold tracking-widest text-white/90">
                AV
              </span>
            </div>
          ))}
        </div>

        <div className="relative z-10 max-w-[960px] mx-auto space-y-10">
          {/* Staggered Editorial Display Header */}
          <div className="space-y-4">
            <div className="flex items-center gap-6">
              <h2 className="editorial-glow-title shrink-0">FIND YOUR</h2>
              <div className="h-px flex-1 bg-white/25 hidden sm:block" />
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:items-end justify-between gap-6">
              <div className="space-y-1.5">
                <p className="text-xs font-bold tracking-[2.5px] uppercase text-[#00f0ff]">
                  24 FREQUENCIES // STYLE FINDER
                </p>
                <p className="text-xs font-bold tracking-[2px] uppercase text-white/60">
                  DISCOVER YOUR INNER PALETTE
                </p>
              </div>
              <h2 className="editorial-glow-title sm:text-right">AUREVÉ.</h2>
            </div>
          </div>

          {/* Inline DD / MM + REVEAL Form */}
          <div className="pt-8 border-t border-white/20 space-y-4">
            <form
              onSubmit={handleSubmit}
              className="flex flex-wrap items-center gap-3 !max-w-none"
            >
              <div className="flex items-center gap-2">
                <label htmlFor="bddate" className="sr-only">
                  Day
                </label>
                <input
                  id="bddate"
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  value={day}
                  onChange={(e) => {
                    setDay(e.target.value.replace(/\D/g, ''));
                    setErrorMsg('');
                  }}
                  placeholder="DD"
                  className="shaky-date-input"
                  aria-label="Birth day"
                />
                <span className="text-xl font-bold text-white/40 select-none">
                  /
                </span>
                <label htmlFor="bdmonth" className="sr-only">
                  Month
                </label>
                <input
                  id="bdmonth"
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  value={month}
                  onChange={(e) => {
                    setMonth(e.target.value.replace(/\D/g, ''));
                    setErrorMsg('');
                  }}
                  placeholder="MM"
                  className="shaky-date-input"
                  aria-label="Birth month"
                />
              </div>

              <button
                type="submit"
                disabled={!canSubmit}
                className="h-12 px-7 rounded-[8px] bg-[#00f0ff] text-[#070709] text-xs font-extrabold tracking-[2px] uppercase cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed hover:bg-white transition-colors"
              >
                REVEAL
              </button>

              <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
                {PRESET_DATES.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setDay(preset.day);
                      setMonth(preset.month);
                      revealForDate(preset.day, preset.month);
                    }}
                    className="px-3 py-1.5 rounded-full text-[11px] font-bold tracking-[1.2px] uppercase bg-white/5 border border-white/15 text-white/75 hover:border-[#00f0ff] hover:text-[#00f0ff] transition-colors cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </form>

            {errorMsg ? (
              <p role="alert" className="text-xs font-bold text-[#ff8fdd]">
                {errorMsg}
              </p>
            ) : (
              <p className="text-xs text-white/50">
                Enter any DD / MM date (currently tuned to{' '}
                <span className="text-[#00f0ff] font-bold">
                  {Number.isInteger(dayNum) && Number.isInteger(monthNum)
                    ? revealedDateLabel
                    : '15/08'}
                </span>
                ) to remix the 15-piece matrix below.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Hot Pink Stage + Overlapping 5x3 Matrix + Footer */}
      <section className="shaky-pink-stage">
        {revealedOffset !== null && (
          <div id="showaureve" className="reveal-matrix-section">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-5 mb-5 border-b border-white/10">
              <div>
                <p className="text-[11px] font-bold tracking-[2.2px] uppercase text-[#00f0ff]">
                  {`FREQUENCY ${revealedDateLabel} // CURATED MATRIX`}
                </p>
                <h3 className="text-lg font-bold text-white mt-1">
                  15 Matching AUREVÉ Drops
                </h3>
              </div>
              <Link
                to="/collections/all"
                className="shaky-cyan-link text-xs font-bold tracking-[1.5px] uppercase"
              >
                View All Catalog →
              </Link>
            </div>

            <div className="matrix-grid-5x3">
              {matrixCards.map((entry) =>
                entry.kind === 'shopify' ? (
                  <Link
                    key={entry.slotKey}
                    to={`/products/${entry.product.handle}`}
                    prefetch="intent"
                    className="recshaky-card group"
                  >
                    <div
                      className="aspect-square rounded-[8px] overflow-hidden flex items-center justify-center p-2"
                      style={{backgroundColor: entry.tileColor}}
                    >
                      {entry.product.featuredImage ? (
                        <Image
                          data={entry.product.featuredImage}
                          aspectRatio="1/1"
                          sizes="(min-width: 960px) 190px, 45vw"
                          alt={
                            entry.product.featuredImage.altText ||
                            entry.product.title
                          }
                          className="w-full h-full object-cover rounded-[6px] group-hover:scale-105 transition-transform duration-200"
                        />
                      ) : (
                        <DemoSilhouette silhouette="hoodie" />
                      )}
                    </div>
                    <div className="pt-2.5 px-1 space-y-0.5">
                      <div className="recshaky-label text-xs font-bold truncate">
                        {entry.product.title}
                      </div>
                      <div className="text-[11px] font-semibold text-white/55">
                        <Money data={entry.product.priceRange.minVariantPrice} />
                      </div>
                    </div>
                  </Link>
                ) : (
                  <Link
                    key={entry.slotKey}
                    to={entry.item.to}
                    prefetch="intent"
                    className="recshaky-card group"
                  >
                    <div
                      className="aspect-square rounded-[8px] overflow-hidden flex flex-col items-center justify-center p-3 relative"
                      style={{backgroundColor: entry.item.tileColor}}
                    >
                      <span className="absolute top-2 left-2.5 text-[10px] font-extrabold tracking-widest text-white/80">
                        {entry.item.code}
                      </span>
                      <div className="w-20 h-20 group-hover:scale-110 transition-transform duration-200">
                        <DemoSilhouette silhouette={entry.item.silhouette} />
                      </div>
                    </div>
                    <div className="pt-2.5 px-1 space-y-0.5">
                      <div className="recshaky-label text-xs font-bold truncate">
                        {entry.item.title}
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-white/55">
                        <span className="truncate">{entry.item.subtitle}</span>
                        <span>{entry.item.priceLabel}</span>
                      </div>
                    </div>
                  </Link>
                ),
              )}
            </div>
          </div>
        )}

        <footer className="shaky-footer-line">
          <span>@2026 AUREVÉ Copyright | </span>
          <button
            type="button"
            className="shaky-footer-link"
            onClick={() => setLegalOpen(true)}
          >
            Legal
          </button>
        </footer>
      </section>

      {/* Legal Modal */}
      {legalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="sys-legal-title"
          className="fixed inset-0 z-[1100] flex items-center justify-center p-4"
        >
          <button
            type="button"
            aria-label="Close legal modal"
            className="fixed inset-0 bg-black/75 backdrop-blur-md border-0 cursor-default"
            onClick={() => setLegalOpen(false)}
          />
          <div className="relative z-10 w-full max-w-[600px] rounded-[12px] bg-[#141722] border border-white/15 p-6 sm:p-8 text-white shadow-2xl space-y-5 font-sans">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3
                id="sys-legal-title"
                className="text-lg font-bold text-[#63b3ed] m-0"
              >
                AUREVÉ · Legal &amp; Brand Notice
              </h3>
              <button
                type="button"
                aria-label="Close legal modal"
                onClick={() => setLegalOpen(false)}
                className="text-white/70 hover:text-white text-xl font-bold bg-transparent border-0 cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="space-y-4 text-sm text-white/80 leading-relaxed">
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#63b3ed] mb-1">
                  Original Storefront Experience
                </h4>
                <p>
                  All AUREVÉ brand identity, kinetic illustrations, capsule
                  names, and interactive visual modules are configured for your
                  Shopify Hydrogen storefront.
                </p>
              </div>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#63b3ed] mb-1">
                  Catalog &amp; Store Policies
                </h4>
                <p>
                  Review live store{' '}
                  <Link
                    to="/policies/privacy-policy"
                    className="text-[#00f0ff] underline"
                    onClick={() => setLegalOpen(false)}
                  >
                    Privacy Policy
                  </Link>{' '}
                  and{' '}
                  <Link
                    to="/policies/terms-of-service"
                    className="text-[#00f0ff] underline"
                    onClick={() => setLegalOpen(false)}
                  >
                    Terms of Service
                  </Link>{' '}
                  for checkout and order details.
                </p>
              </div>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#63b3ed] mb-1">
                  Collaboration &amp; Drops
                </h4>
                <p>
                  Connect your live Shopify catalog products anytime by updating
                  Storefront API collections or linking via Shopify CLI.
                </p>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-3">
              <Link
                to="/collections/all"
                onClick={() => setLegalOpen(false)}
                className="shaky-cta-btn"
              >
                COLLABORATION &amp; SHOP →
              </Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function DemoSilhouette({
  silhouette,
}: {
  silhouette: DemoMatrixItem['silhouette'];
}) {
  if (silhouette === 'cap') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md">
        <path
          d="M22 58 C22 36, 76 36, 76 58 L88 64 C72 68, 36 68, 22 62 Z"
          fill="#ffffff"
        />
        <circle cx="49" cy="40" r="4" fill="#111118" />
      </svg>
    );
  }
  if (silhouette === 'tote') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md">
        <path
          d="M36 34 C36 18, 64 18, 64 34"
          fill="none"
          stroke="#ffffff"
          strokeWidth="6"
          strokeLinecap="round"
        />
        <rect x="26" y="34" width="48" height="48" rx="6" fill="#ffffff" />
        <text
          x="50"
          y="62"
          textAnchor="middle"
          fontSize="10"
          fontWeight="800"
          fill="#111118"
        >
          AV
        </text>
      </svg>
    );
  }
  if (silhouette === 'tee') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md">
        <path
          d="M30 22 L12 36 L22 48 L30 42 L30 82 L70 82 L70 42 L78 48 L88 36 L70 22 L58 26 C53 31, 47 31, 42 26 Z"
          fill="#ffffff"
        />
      </svg>
    );
  }
  if (silhouette === 'jacket') {
    return (
      <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md">
        <path
          d="M30 20 L14 38 L22 70 L32 68 L32 82 L68 82 L68 68 L78 70 L86 38 L70 20 Z"
          fill="#ffffff"
        />
        <line x1="50" y1="24" x2="50" y2="82" stroke="#111118" strokeWidth="3" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 100 100" className="w-full h-full drop-shadow-md">
      <path
        d="M34 22 C38 14, 62 14, 66 22 L84 36 L76 68 L68 66 L68 84 L32 84 L32 66 L24 68 L16 36 Z"
        fill="#ffffff"
      />
      <rect x="38" y="54" width="24" height="16" rx="4" fill="#111118" opacity="0.16" />
    </svg>
  );
}
