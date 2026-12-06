// ---- محاسبه دقیق ژئودتیک طول، محیط و مساحت برای نقشه و معابر ----

export interface LatLngPoint {
  lat: number;
  lng: number;
}

const DEG_TO_RAD = Math.PI / 180;
const EARTH_MEAN_RADIUS_M = 6371008.8;
const WGS84_SEMI_MAJOR_M = 6378137;

/** فاصله ژئودتیک بین دو نقطه (متر) با فرمول هاورساین */
export function distanceMeters(a: LatLngPoint, b: LatLngPoint): number {
  const dLat = (b.lat - a.lat) * DEG_TO_RAD;
  const dLng = (b.lng - a.lng) * DEG_TO_RAD;
  const lat1 = a.lat * DEG_TO_RAD;
  const lat2 = b.lat * DEG_TO_RAD;
  const h =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * EARTH_MEAN_RADIUS_M * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** طول کل یک مسیر چندنقطه‌ای به متر */
export function polylineLengthMeters(points: LatLngPoint[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    total += distanceMeters(points[i - 1], points[i]);
  }
  return total;
}

/** محیط یک چندضلعی بسته به متر */
export function polygonPerimeterMeters(points: LatLngPoint[]): number {
  if (points.length < 2) return 0;
  const len = polylineLengthMeters(points);
  if (points.length >= 3) {
    return len + distanceMeters(points[points.length - 1], points[0]);
  }
  return len;
}

/**
 * مساحت ژئودتیک چندضلعی روی کره WGS84 به متر مربع
 * (فرمول استاندارد Chamberlain & Duquette 2007 معادل L.GeometryUtil.geodesicArea)
 */
export function polygonAreaSqMeters(points: LatLngPoint[]): number {
  const n = points.length;
  if (n < 3) return 0;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    area +=
      ((p2.lng - p1.lng) * DEG_TO_RAD) *
      (2 + Math.sin(p1.lat * DEG_TO_RAD) + Math.sin(p2.lat * DEG_TO_RAD));
  }
  return Math.abs((area * WGS84_SEMI_MAJOR_M * WGS84_SEMI_MAJOR_M) / 2);
}

/** محاسبه طول و مساحت برای یک شیء هندسی GeoJSON */
export function measureGeoJsonGeometry(geometry: { type: string; coordinates: unknown } | null | undefined): {
  lengthM: number | null;
  areaM2: number | null;
} {
  if (!geometry || !geometry.coordinates) return { lengthM: null, areaM2: null };

  const toPts = (ring: number[][]): LatLngPoint[] =>
    ring.map((c) => ({ lng: Number(c[0]), lat: Number(c[1]) }));

  const ringArea = (rings: number[][][]): { perim: number; area: number } => {
    if (!rings.length) return { perim: 0, area: 0 };
    const outer = toPts(rings[0]);
    let area = polygonAreaSqMeters(outer);
    let perim = polygonPerimeterMeters(outer);
    for (let i = 1; i < rings.length; i++) {
      const hole = toPts(rings[i]);
      area = Math.max(0, area - polygonAreaSqMeters(hole));
      perim += polygonPerimeterMeters(hole);
    }
    return { perim, area };
  };

  switch (geometry.type) {
    case "LineString": {
      const pts = toPts(geometry.coordinates as number[][]);
      return { lengthM: round2(polylineLengthMeters(pts)), areaM2: null };
    }
    case "MultiLineString": {
      const lines = geometry.coordinates as number[][][];
      let total = 0;
      for (const line of lines) total += polylineLengthMeters(toPts(line));
      return { lengthM: round2(total), areaM2: null };
    }
    case "Polygon": {
      const { perim, area } = ringArea(geometry.coordinates as number[][][]);
      return { lengthM: round2(perim), areaM2: round2(area) };
    }
    case "MultiPolygon": {
      const polys = geometry.coordinates as number[][][][];
      let totalArea = 0;
      let totalPerim = 0;
      for (const poly of polys) {
        const { perim, area } = ringArea(poly);
        totalArea += area;
        totalPerim += perim;
      }
      return { lengthM: round2(totalPerim), areaM2: round2(totalArea) };
    }
    default:
      return { lengthM: null, areaM2: null };
  }
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

const faNum = (n: number, maxDecimals = 2) =>
  n.toLocaleString("fa-IR", { maximumFractionDigits: maxDecimals });

/** قالب‌بندی فارسی طول (متر و کیلومتر) */
export function formatLength(meters: number): string {
  if (!Number.isFinite(meters)) return "—";
  if (meters >= 1000) {
    return `${faNum(meters / 1000, 2)} کیلومتر (${faNum(meters, 1)} متر)`;
  }
  return `${faNum(meters, 1)} متر`;
}

/** قالب‌بندی کوتاه طول برای جدول و برچسب‌ها */
export function formatLengthShort(meters: number): string {
  if (!Number.isFinite(meters)) return "—";
  if (meters >= 1000) return `${faNum(meters / 1000, 2)} کیلومتر`;
  return `${faNum(meters, 1)} متر`;
}

/** قالب‌بندی فارسی مساحت (متر مربع، هکتار، کیلومتر مربع) */
export function formatArea(sqMeters: number): string {
  if (!Number.isFinite(sqMeters)) return "—";
  if (sqMeters >= 1_000_000) {
    return `${faNum(sqMeters / 1_000_000, 3)} کیلومتر مربع (${faNum(sqMeters / 10_000, 2)} هکتار)`;
  }
  if (sqMeters >= 10_000) {
    return `${faNum(sqMeters / 10_000, 2)} هکتار (${faNum(sqMeters, 0)} م²)`;
  }
  return `${faNum(sqMeters, 1)} متر مربع`;
}

/** قالب‌بندی کوتاه مساحت برای جدول */
export function formatAreaShort(sqMeters: number): string {
  if (!Number.isFinite(sqMeters)) return "—";
  if (sqMeters >= 10_000) return `${faNum(sqMeters / 10_000, 2)} هکتار`;
  return `${faNum(sqMeters, 1)} م²`;
}

/** تشخیص خودکار عرض معبر از ستون‌های متداول جدول توصیفی */
export function detectStreetWidthMeters(attrs: Record<string, unknown> | null | undefined): number | null {
  if (!attrs) return null;
  const candidateKeys = ["width", "arz", "street_width", "road_width", "w", "عرض", "عرض_معبر"];
  for (const [k, v] of Object.entries(attrs)) {
    const lk = k.toLowerCase();
    if (candidateKeys.includes(lk) || lk.includes("width") || lk.includes("arz") || lk.includes("عرض")) {
      const num = Number(v);
      if (Number.isFinite(num) && num > 0 && num < 500) return num;
    }
  }
  return null;
}
