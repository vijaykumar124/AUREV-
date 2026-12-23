export const DIVERSE_THEME_COLORS = [
  '#ec52be',
  '#0f2350',
  '#f35f20',
  '#014127',
  '#7e0f2b',
  '#006d77',
  '#581074',
  '#9d2215',
  '#6545d8',
  '#69821b',
  '#a32454',
  '#004b23',
  '#7f1184',
  '#005f73',
  '#e95388',
  '#008db7',
  '#674196',
  '#990000',
  '#164a84',
  '#76239c',
  '#016257',
  '#ea5550',
  '#300c52',
  '#01998f',
] as const;

export const MATRIX_TILE_COLORS = [
  '#ec52be',
  '#008db7',
  '#f35f20',
  '#6545d8',
  '#01998f',
  '#e95388',
  '#69821b',
  '#7e0f2b',
  '#164a84',
  '#ea5550',
  '#581074',
  '#006d77',
  '#9d2215',
  '#014127',
  '#76239c',
] as const;

export interface DemoMatrixItem {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  priceLabel: string;
  tileColor: string;
  to: string;
  silhouette: 'hoodie' | 'tee' | 'cap' | 'tote' | 'jacket';
}

export const DEMO_MATRIX_ITEMS: DemoMatrixItem[] = [
  {
    id: 'demo-01',
    code: 'AUREVÉ #101',
    title: 'Aether Heavyweight Hoodie',
    subtitle: '480 GSM Loopback',
    priceLabel: '₹4,990',
    tileColor: MATRIX_TILE_COLORS[0],
    to: '/collections/all',
    silhouette: 'hoodie',
  },
  {
    id: 'demo-02',
    code: 'AUREVÉ #204',
    title: 'Kinetic Boxy Tee',
    subtitle: '260 GSM Combed',
    priceLabel: '₹2,190',
    tileColor: MATRIX_TILE_COLORS[1],
    to: '/collections/all',
    silhouette: 'tee',
  },
  {
    id: 'demo-03',
    code: 'AUREVÉ #309',
    title: 'Signal Nylon Cap',
    subtitle: '6-Panel Unstructured',
    priceLabel: '₹1,690',
    tileColor: MATRIX_TILE_COLORS[2],
    to: '/collections/all',
    silhouette: 'cap',
  },
  {
    id: 'demo-04',
    code: 'AUREVÉ #412',
    title: 'Frequency Fleece Zip',
    subtitle: 'Pigment Dyed',
    priceLabel: '₹5,490',
    tileColor: MATRIX_TILE_COLORS[3],
    to: '/collections/all',
    silhouette: 'jacket',
  },
  {
    id: 'demo-05',
    code: 'AUREVÉ #518',
    title: 'Prism Studio Tote',
    subtitle: 'Heavy Canvas 16oz',
    priceLabel: '₹1,890',
    tileColor: MATRIX_TILE_COLORS[4],
    to: '/collections/all',
    silhouette: 'tote',
  },
  {
    id: 'demo-06',
    code: 'AUREVÉ #623',
    title: 'Midnight Mesh Overshirt',
    subtitle: 'Breathable Weave',
    priceLabel: '₹3,990',
    tileColor: MATRIX_TILE_COLORS[5],
    to: '/collections/all',
    silhouette: 'jacket',
  },
  {
    id: 'demo-07',
    code: 'AUREVÉ #731',
    title: 'Neon Acid Pullover',
    subtitle: 'Enzyme Wash',
    priceLabel: '₹4,690',
    tileColor: MATRIX_TILE_COLORS[6],
    to: '/collections/all',
    silhouette: 'hoodie',
  },
  {
    id: 'demo-08',
    code: 'AUREVÉ #845',
    title: 'Crimson Archive Tee',
    subtitle: 'Screenprint Back',
    priceLabel: '₹2,390',
    tileColor: MATRIX_TILE_COLORS[7],
    to: '/collections/all',
    silhouette: 'tee',
  },
  {
    id: 'demo-09',
    code: 'AUREVÉ #952',
    title: 'Cobalt Utility Jacket',
    subtitle: 'Ripstop Shell',
    priceLabel: '₹6,490',
    tileColor: MATRIX_TILE_COLORS[8],
    to: '/collections/all',
    silhouette: 'jacket',
  },
  {
    id: 'demo-10',
    code: 'AUREVÉ #1064',
    title: 'Solar Drop Hoodie',
    subtitle: 'Drop Shoulder Fit',
    priceLabel: '₹4,890',
    tileColor: MATRIX_TILE_COLORS[9],
    to: '/collections/all',
    silhouette: 'hoodie',
  },
  {
    id: 'demo-11',
    code: 'AUREVÉ #1178',
    title: 'Ultraviolet Graphic Tee',
    subtitle: 'Puff Ink Print',
    priceLabel: '₹2,290',
    tileColor: MATRIX_TILE_COLORS[10],
    to: '/collections/all',
    silhouette: 'tee',
  },
  {
    id: 'demo-12',
    code: 'AUREVÉ #1289',
    title: 'Tidal Studio Cap',
    subtitle: 'Embroidered Crest',
    priceLabel: '₹1,590',
    tileColor: MATRIX_TILE_COLORS[11],
    to: '/collections/all',
    silhouette: 'cap',
  },
  {
    id: 'demo-13',
    code: 'AUREVÉ #1402',
    title: 'Ember Carryall Tote',
    subtitle: 'Crossbody Strap',
    priceLabel: '₹2,090',
    tileColor: MATRIX_TILE_COLORS[12],
    to: '/collections/all',
    silhouette: 'tote',
  },
  {
    id: 'demo-14',
    code: 'AUREVÉ #1516',
    title: 'Forest Knit Crewneck',
    subtitle: 'Brushed Cotton',
    priceLabel: '₹4,290',
    tileColor: MATRIX_TILE_COLORS[13],
    to: '/collections/all',
    silhouette: 'hoodie',
  },
  {
    id: 'demo-15',
    code: 'AUREVÉ #1620',
    title: 'Orchid Capsule Tee',
    subtitle: 'Limited Run',
    priceLabel: '₹2,490',
    tileColor: MATRIX_TILE_COLORS[14],
    to: '/collections/all',
    silhouette: 'tee',
  },
];

export function isValidDayMonth(day: number, month: number): boolean {
  if (!Number.isInteger(day) || !Number.isInteger(month)) return false;
  if (month < 1 || month > 12 || day < 1) return false;
  const maxDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= maxDays[month - 1];
}

export function getSeededRotationOffset(day: number, month: number): number {
  return (day * 7 + month * 13) % DEMO_MATRIX_ITEMS.length;
}
