// ---- ابزار اندازه‌گیری لیفلت (طول، مساحت) و محاسبه طول و مساحت خیابان ----
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";

import {
  distanceMeters,
  formatArea,
  formatLength,
  formatLengthShort,
  polygonAreaSqMeters,
  polygonPerimeterMeters,
  polylineLengthMeters,
  type LatLngPoint,
} from "../utils/geometryMeasure";
import { IconArea, IconCalculator, IconCheck, IconClose, IconCopy, IconRuler, IconTrash, IconUndo } from "./Icons";

export type MeasureMode = "distance" | "area" | "street";

export interface SelectedStreetMeasure {
  id: string;
  name: string;
  lengthM: number | null;
  areaM2: number | null;
  widthM: number | null;
  geomType: string | null;
}

export interface MeasureToolProps {
  map: React.RefObject<L.Map | null>;
  active: boolean;
  mode: MeasureMode;
  onModeChange: (m: MeasureMode) => void;
  onDrawingActiveChange: (isDrawing: boolean) => void;
  selectedStreet: SelectedStreetMeasure | null;
  layerSummary?: { name: string; count: number; totalLengthM: number; totalAreaM2: number } | null;
  onClose: () => void;
}

const WIDTH_PRESETS = [6, 8, 10, 12, 15, 20];

export default function MeasureTool({
  map,
  active,
  mode,
  onModeChange,
  onDrawingActiveChange,
  selectedStreet,
  layerSummary,
  onClose,
}: MeasureToolProps) {
  const [points, setPoints] = useState<LatLngPoint[]>([]);
  const [hoverPt, setHoverPt] = useState<LatLngPoint | null>(null);
  const [finished, setFinished] = useState(false);
  const [streetWidth, setStreetWidth] = useState<string>("8");
  const [copied, setCopied] = useState(false);

  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const cursorTooltipRef = useRef<L.Tooltip | null>(null);

  // همگام‌سازی خودکار عرض معبر هنگام انتخاب خیابان دارای ستون عرض
  useEffect(() => {
    if (selectedStreet?.widthM && selectedStreet.widthM > 0) {
      setStreetWidth(String(selectedStreet.widthM));
    }
  }, [selectedStreet?.id, selectedStreet?.widthM]);

  const isDrawing = active && !finished && (mode === "distance" || mode === "area");

  useEffect(() => {
    onDrawingActiveChange(isDrawing);
  }, [isDrawing, onDrawingActiveChange]);

  // پاک‌کردن نقاط هنگام تغییر حالت بین طول و مساحت
  const switchMode = (next: MeasureMode) => {
    if (next !== mode) {
      setPoints([]);
      setHoverPt(null);
      setFinished(false);
      onModeChange(next);
    }
  };

  const resetMeasure = () => {
    setPoints([]);
    setHoverPt(null);
    setFinished(false);
  };

  const undoLast = () => {
    setPoints((p) => {
      const next = p.slice(0, -1);
      if (next.length === 0) setFinished(false);
      return next;
    });
  };

  // ---------------- مدیریت رویدادهای نقشه هنگام اندازه‌گیری ----------------
  useEffect(() => {
    const m = map.current;
    if (!m) return;

    if (!active) {
      layerGroupRef.current?.clearLayers();
      if (cursorTooltipRef.current) {
        m.removeLayer(cursorTooltipRef.current);
        cursorTooltipRef.current = null;
      }
      m.getContainer().classList.remove("measuring-cursor");
      if (!m.doubleClickZoom.enabled()) m.doubleClickZoom.enable();
      return;
    }

    if (!layerGroupRef.current) {
      layerGroupRef.current = L.layerGroup().addTo(m);
    }

    if (!isDrawing) {
      m.getContainer().classList.remove("measuring-cursor");
      if (!m.doubleClickZoom.enabled()) m.doubleClickZoom.enable();
      if (cursorTooltipRef.current) {
        m.removeLayer(cursorTooltipRef.current);
        cursorTooltipRef.current = null;
      }
      setHoverPt(null);
      return;
    }

    m.getContainer().classList.add("measuring-cursor");
    m.doubleClickZoom.disable();

    const onClick = (e: L.LeafletMouseEvent) => {
      // جلوگیری از افزودن نقطه تکراری هنگام دابل‌کلیک
      if ((e.originalEvent as MouseEvent)?.detail > 1) return;
      const pt: LatLngPoint = { lat: e.latlng.lat, lng: e.latlng.lng };
      setPoints((prev) => {
        const last = prev[prev.length - 1];
        if (last && distanceMeters(last, pt) < 0.05) return prev;
        return [...prev, pt];
      });
    };

    const onMouseMove = (e: L.LeafletMouseEvent) => {
      setHoverPt({ lat: e.latlng.lat, lng: e.latlng.lng });
    };

    const onDblClick = (e: L.LeafletMouseEvent) => {
      L.DomEvent.stop(e);
      setFinished(true);
      setHoverPt(null);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setFinished(true);
        setHoverPt(null);
      } else if (e.key === "Backspace" || (e.key === "z" && (e.ctrlKey || e.metaKey))) {
        setPoints((p) => p.slice(0, -1));
      }
    };

    m.on("click", onClick);
    m.on("mousemove", onMouseMove);
    m.on("dblclick", onDblClick);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      m.off("click", onClick);
      m.off("mousemove", onMouseMove);
      m.off("dblclick", onDblClick);
      window.removeEventListener("keydown", onKeyDown);
      m.getContainer().classList.remove("measuring-cursor");
      if (!m.doubleClickZoom.enabled()) m.doubleClickZoom.enable();
    };
  }, [map, active, isDrawing]);

  // پاک‌سازی کامل هنگام unmount
  useEffect(() => {
    const m = map.current;
    return () => {
      if (m && layerGroupRef.current) {
        m.removeLayer(layerGroupRef.current);
        layerGroupRef.current = null;
      }
      if (m && cursorTooltipRef.current) {
        m.removeLayer(cursorTooltipRef.current);
        cursorTooltipRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------------- رسم گرافیک اندازه‌گیری روی نقشه ----------------
  useEffect(() => {
    const m = map.current;
    const grp = layerGroupRef.current;
    if (!m || !grp) return;
    grp.clearLayers();

    if (!active || mode === "street" || points.length === 0) {
      if (cursorTooltipRef.current) {
        m.removeLayer(cursorTooltipRef.current);
        cursorTooltipRef.current = null;
      }
      return;
    }

    const accent = mode === "area" ? "#059669" : "#0284c7";
    const latlngs = points.map((p) => L.latLng(p.lat, p.lng));

    // خط یا چندضلعی اصلی نقاط ثبت‌شده
    if (mode === "distance") {
      if (latlngs.length >= 2) {
        L.polyline(latlngs, { color: accent, weight: 3.5, opacity: 0.95 }).addTo(grp);
      }
      // برچسب طول هر قطعه
      if (points.length <= 16) {
        for (let i = 1; i < points.length; i++) {
          const segLen = distanceMeters(points[i - 1], points[i]);
          const mid = L.latLng(
            (points[i - 1].lat + points[i].lat) / 2,
            (points[i - 1].lng + points[i].lng) / 2,
          );
          L.tooltip({
            permanent: true,
            direction: "center",
            className: "measure-seg-tip",
            interactive: false,
          })
            .setLatLng(mid)
            .setContent(formatLengthShort(segLen))
            .addTo(grp);
        }
      }
    } else if (mode === "area") {
      const previewPts = !finished && hoverPt ? [...points, hoverPt] : points;
      const previewLatLngs = previewPts.map((p) => L.latLng(p.lat, p.lng));
      if (previewLatLngs.length >= 3) {
        L.polygon(previewLatLngs, {
          color: accent,
          weight: 3,
          fillColor: "#10b981",
          fillOpacity: 0.2,
          dashArray: finished ? undefined : "6,5",
        }).addTo(grp);
      } else if (previewLatLngs.length === 2) {
        L.polyline(previewLatLngs, { color: accent, weight: 2.5, dashArray: "6,5" }).addTo(grp);
      }
    }

    // خط راهنمای لحظه‌ای از آخرین نقطه تا مکان‌نما
    if (mode === "distance" && !finished && hoverPt && points.length >= 1) {
      const last = points[points.length - 1];
      L.polyline([L.latLng(last.lat, last.lng), L.latLng(hoverPt.lat, hoverPt.lng)], {
        color: accent,
        weight: 2.5,
        dashArray: "6,6",
        opacity: 0.75,
      }).addTo(grp);
    }

    // نقاط رأس
    points.forEach((p, idx) => {
      L.circleMarker([p.lat, p.lng], {
        radius: idx === 0 ? 6 : 5,
        color: accent,
        weight: 2.5,
        fillColor: idx === 0 ? accent : "#ffffff",
        fillOpacity: 1,
        interactive: false,
      }).addTo(grp);
    });

    // برچسب لحظه‌ای کنار مکان‌نما هنگام رسم
    if (!finished && hoverPt) {
      const livePts = [...points, hoverPt];
      let html = "";
      if (mode === "distance") {
        const seg = distanceMeters(points[points.length - 1], hoverPt);
        const tot = polylineLengthMeters(livePts);
        html = `قطعه: <strong>${formatLengthShort(seg)}</strong><br/>مجموع: <strong>${formatLengthShort(tot)}</strong>`;
      } else {
        const area = polygonAreaSqMeters(livePts);
        const perim = polygonPerimeterMeters(livePts);
        html =
          livePts.length >= 3
            ? `مساحت: <strong>${formatArea(area)}</strong><br/>محیط: <strong>${formatLengthShort(perim)}</strong>`
            : `محیط: <strong>${formatLengthShort(perim)}</strong> (حداقل ۳ نقطه)`;
      }
      if (!cursorTooltipRef.current) {
        cursorTooltipRef.current = L.tooltip({
          permanent: true,
          direction: "left",
          offset: [-14, 0],
          className: "measure-live-tip",
          interactive: false,
        })
          .setLatLng([hoverPt.lat, hoverPt.lng])
          .setContent(html)
          .addTo(m);
      } else {
        cursorTooltipRef.current.setLatLng([hoverPt.lat, hoverPt.lng]).setContent(html);
      }
    } else if (cursorTooltipRef.current) {
      m.removeLayer(cursorTooltipRef.current);
      cursorTooltipRef.current = null;
    }

    // برچسب نتیجه نهایی روی شکل وقتی رسم پایان یافته است
    if (finished && points.length >= 2) {
      if (mode === "distance") {
        const tot = polylineLengthMeters(points);
        const last = points[points.length - 1];
        L.tooltip({
          permanent: true,
          direction: "top",
          offset: [0, -8],
          className: "measure-live-tip",
        })
          .setLatLng([last.lat, last.lng])
          .setContent(`طول کل: <strong>${formatLengthShort(tot)}</strong>`)
          .addTo(grp);
      } else if (mode === "area" && points.length >= 3) {
        const area = polygonAreaSqMeters(points);
        const bounds = L.latLngBounds(latlngs);
        L.tooltip({
          permanent: true,
          direction: "center",
          className: "measure-live-tip",
        })
          .setLatLng(bounds.getCenter())
          .setContent(`مساحت: <strong>${formatArea(area)}</strong>`)
          .addTo(grp);
      }
    }
  }, [map, active, mode, points, hoverPt, finished]);

  // ---------------- محاسبه‌های نمایشی ----------------
  const livePoints = useMemo(
    () => (!finished && hoverPt && points.length > 0 ? [...points, hoverPt] : points),
    [points, hoverPt, finished],
  );

  const measuredLengthM = useMemo(
    () => (mode === "distance" ? polylineLengthMeters(livePoints) : polygonPerimeterMeters(livePoints)),
    [mode, livePoints],
  );

  const lastSegM = useMemo(() => {
    if (livePoints.length < 2) return 0;
    return distanceMeters(livePoints[livePoints.length - 2], livePoints[livePoints.length - 1]);
  }, [livePoints]);

  const measuredAreaM2 = useMemo(
    () => (mode === "area" ? polygonAreaSqMeters(livePoints) : 0),
    [mode, livePoints],
  );

  const widthNum = Number(streetWidth);
  const validWidth = Number.isFinite(widthNum) && widthNum > 0 ? widthNum : 0;

  const activeLengthForCalc =
    mode === "street"
      ? selectedStreet?.lengthM ?? 0
      : mode === "distance"
      ? measuredLengthM
      : 0;

  const streetCalcAreaM2 =
    mode === "street" && selectedStreet?.areaM2 != null
      ? selectedStreet.areaM2
      : activeLengthForCalc > 0 && validWidth > 0
      ? activeLengthForCalc * validWidth
      : 0;

  const copySummary = async () => {
    let text = "";
    if (mode === "distance") {
      text = `طول اندازه‌گیری‌شده: ${formatLength(measuredLengthM)}`;
      if (validWidth > 0 && measuredLengthM > 0) {
        text += ` | عرض معبر: ${widthNum} متر | مساحت برآوردی: ${formatArea(measuredLengthM * validWidth)}`;
      }
    } else if (mode === "area") {
      text = `مساحت: ${formatArea(measuredAreaM2)} | محیط: ${formatLength(measuredLengthM)}`;
    } else if (selectedStreet) {
      text = `معبر: ${selectedStreet.name}`;
      if (selectedStreet.lengthM != null) text += ` | طول: ${formatLength(selectedStreet.lengthM)}`;
      if (selectedStreet.areaM2 != null) {
        text += ` | مساحت: ${formatArea(selectedStreet.areaM2)}`;
      } else if (validWidth > 0 && selectedStreet.lengthM != null) {
        text += ` | عرض: ${widthNum} متر | مساحت معبر: ${formatArea(selectedStreet.lengthM * validWidth)}`;
      }
    }
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* دسترسی به کلیپ‌بورد مسدود است */
    }
  };

  if (!active) return null;

  return (
    <div className="map-overlay measure-panel" role="region" aria-label="ابزار اندازه‌گیری و محاسبه معابر">
      <div className="measure-head">
        <div className="measure-title">
          <IconRuler size={16} />
          <strong>اندازه‌گیری و محاسبه معبر</strong>
        </div>
        <button className="x-btn" onClick={onClose} title="بستن ابزار اندازه‌گیری" aria-label="بستن">
          <IconClose size={16} />
        </button>
      </div>

      <div className="measure-tabs">
        <button
          className={mode === "distance" ? "active" : ""}
          onClick={() => switchMode("distance")}
          title="اندازه‌گیری فاصله و طول روی نقشه"
        >
          <IconRuler size={14} />
          <span>طول</span>
        </button>
        <button
          className={mode === "area" ? "active" : ""}
          onClick={() => switchMode("area")}
          title="اندازه‌گیری مساحت چندضلعی روی نقشه"
        >
          <IconArea size={14} />
          <span>مساحت</span>
        </button>
        <button
          className={mode === "street" ? "active" : ""}
          onClick={() => switchMode("street")}
          title="محاسبه طول و مساحت خیابان انتخابی"
        >
          <IconCalculator size={14} />
          <span>خیابان</span>
        </button>
      </div>

      {/* حالت ۱ و ۲: اندازه‌گیری طول یا مساحت روی نقشه */}
      {(mode === "distance" || mode === "area") && (
        <div className="measure-body">
          <div className="tiny muted">
            {finished
              ? "اندازه‌گیری پایان یافت. می‌توانید نقشه را جابه‌جا یا اندازه‌گیری جدیدی شروع کنید."
              : mode === "distance"
              ? "روی نقشه کلیک کنید تا نقاط مسیر ثبت شوند (دابل‌کلیک برای پایان)."
              : "حداقل ۳ نقطه روی نقشه کلیک کنید تا مساحت محدوده محاسبه شود."}
          </div>

          <div className="measure-metrics">
            {mode === "distance" ? (
              <>
                <div className="metric-box">
                  <span className="tiny muted">طول کل مسیر</span>
                  <strong>{points.length >= 1 ? formatLength(measuredLengthM) : "۰ متر"}</strong>
                </div>
                {points.length >= 2 && (
                  <div className="metric-row tiny">
                    <span className="muted">آخرین قطعه: {formatLengthShort(lastSegM)}</span>
                    <span className="muted">{points.length.toLocaleString("fa-IR")} نقطه</span>
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="metric-box">
                  <span className="tiny muted">مساحت محدوده</span>
                  <strong>{livePoints.length >= 3 ? formatArea(measuredAreaM2) : "—"}</strong>
                </div>
                <div className="metric-row tiny">
                  <span className="muted">محیط: {livePoints.length >= 2 ? formatLengthShort(measuredLengthM) : "۰ متر"}</span>
                  <span className="muted">{points.length.toLocaleString("fa-IR")} رأس</span>
                </div>
              </>
            )}
          </div>

          {/* محاسبه مساحت خیابان از روی طول اندازه‌گیری‌شده */}
          {mode === "distance" && measuredLengthM > 0 && (
            <div className="measure-street-calc">
              <div className="tiny" style={{ fontWeight: 600, marginBottom: 4 }}>
                محاسبه مساحت خیابان با این طول:
              </div>
              <div className="width-row">
                <label className="tiny muted" htmlFor="measure-width-input">عرض معبر (متر):</label>
                <input
                  id="measure-width-input"
                  className="input ltr"
                  type="number"
                  min="0"
                  step="0.5"
                  value={streetWidth}
                  onChange={(e) => setStreetWidth(e.target.value)}
                  style={{ width: 78, padding: "4px 7px" }}
                />
              </div>
              <div className="width-presets">
                {WIDTH_PRESETS.map((w) => (
                  <button
                    key={w}
                    type="button"
                    className={`chip ${Number(streetWidth) === w ? "active" : ""}`}
                    onClick={() => setStreetWidth(String(w))}
                  >
                    {w.toLocaleString("fa-IR")}م
                  </button>
                ))}
              </div>
              {validWidth > 0 && (
                <div className="calc-result">
                  <span className="tiny muted">مساحت سطح معبر:</span>
                  <strong>{formatArea(measuredLengthM * validWidth)}</strong>
                </div>
              )}
            </div>
          )}

          <div className="measure-actions">
            {!finished && points.length >= (mode === "area" ? 3 : 2) && (
              <button className="btn btn-sm btn-primary" onClick={() => setFinished(true)}>
                <IconCheck size={14} /> پایان
              </button>
            )}
            {finished && (
              <button className="btn btn-sm btn-primary" onClick={resetMeasure}>
                اندازه‌گیری جدید
              </button>
            )}
            {points.length > 0 && !finished && (
              <button className="btn btn-sm" onClick={undoLast} title="حذف آخرین نقطه">
                <IconUndo size={14} /> برگشت
              </button>
            )}
            {points.length > 0 && (
              <button className="btn btn-sm" onClick={resetMeasure} title="پاک‌کردن">
                <IconTrash size={14} /> پاک
              </button>
            )}
            {points.length >= 2 && (
              <button className="btn btn-sm" onClick={copySummary} title="کپی نتیجه">
                <IconCopy size={14} /> {copied ? "کپی شد" : "کپی"}
              </button>
            )}
          </div>
        </div>
      )}

      {/* حالت ۳: محاسبه طول و مساحت خیابان / عارضه انتخابی */}
      {mode === "street" && (
        <div className="measure-body">
          {selectedStreet ? (
            <>
              <div className="street-picked-name">{selectedStreet.name}</div>
              <div className="measure-metrics">
                {selectedStreet.lengthM != null && (
                  <div className="metric-box">
                    <span className="tiny muted">
                      {selectedStreet.areaM2 != null ? "محیط محدوده" : "طول دقیق معبر"}
                    </span>
                    <strong>{formatLength(selectedStreet.lengthM)}</strong>
                  </div>
                )}
                {selectedStreet.areaM2 != null && (
                  <div className="metric-box">
                    <span className="tiny muted">مساحت هندسی</span>
                    <strong>{formatArea(selectedStreet.areaM2)}</strong>
                  </div>
                )}
              </div>

              {/* اگر عارضه خطی (خیابان) باشد، مساحت بر اساس عرض محاسبه می‌شود */}
              {selectedStreet.areaM2 == null && selectedStreet.lengthM != null && (
                <div className="measure-street-calc">
                  <div className="width-row">
                    <label className="tiny muted" htmlFor="street-width-input">عرض خیابان (متر):</label>
                    <input
                      id="street-width-input"
                      className="input ltr"
                      type="number"
                      min="0"
                      step="0.5"
                      value={streetWidth}
                      onChange={(e) => setStreetWidth(e.target.value)}
                      style={{ width: 82, padding: "4px 7px" }}
                    />
                  </div>
                  <div className="width-presets">
                    {WIDTH_PRESETS.map((w) => (
                      <button
                        key={w}
                        type="button"
                        className={`chip ${Number(streetWidth) === w ? "active" : ""}`}
                        onClick={() => setStreetWidth(String(w))}
                      >
                        {w.toLocaleString("fa-IR")}م
                      </button>
                    ))}
                  </div>
                  {streetCalcAreaM2 > 0 && (
                    <div className="calc-result">
                      <span className="tiny muted">مساحت سطح معبر (طول × عرض):</span>
                      <strong>{formatArea(streetCalcAreaM2)}</strong>
                    </div>
                  )}
                </div>
              )}

              <div className="measure-actions">
                <button className="btn btn-sm" onClick={copySummary}>
                  <IconCopy size={14} /> {copied ? "کپی شد" : "کپی مشخصات"}
                </button>
                <button className="btn btn-sm" onClick={() => switchMode("distance")}>
                  <IconRuler size={14} /> خط‌کش دستی
                </button>
              </div>
            </>
          ) : (
            <div className="tiny muted" style={{ lineHeight: 1.7 }}>
              روی یک خیابان روی نقشه یا یک ردیف در جدول توصیفی کلیک کنید تا طول دقیق و مساحت آن محاسبه شود.
            </div>
          )}

          {layerSummary && layerSummary.count > 0 && (
            <div className="layer-measure-summary">
              <div className="tiny muted">مجموع کل لایه «{layerSummary.name}» ({layerSummary.count.toLocaleString("fa-IR")} عارضه):</div>
              <div className="tiny" style={{ marginTop: 3 }}>
                {layerSummary.totalLengthM > 0 && (
                  <div>طول کل: <strong>{formatLength(layerSummary.totalLengthM)}</strong></div>
                )}
                {layerSummary.totalAreaM2 > 0 && (
                  <div>مساحت کل: <strong>{formatArea(layerSummary.totalAreaM2)}</strong></div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
