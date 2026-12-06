"""محاسبه طول و مساحت ژئودتیک (بر حسب متر و متر مربع) روی بیضوی WGS84."""
from __future__ import annotations

from typing import Any, Optional

from pyproj import Geod
from shapely.geometry import shape as shapely_shape
from shapely.geometry.base import BaseGeometry

_GEOD = Geod(ellps="WGS84")


def metrics_from_shape(geom: Optional[BaseGeometry]) -> tuple[Optional[str], Optional[float], Optional[float]]:
    """برگرداندن (نوع هندسه، طول/محیط به متر، مساحت به متر مربع) روی WGS84."""
    if geom is None or geom.is_empty:
        return None, None, None

    gtype = geom.geom_type
    if gtype in ("Point", "MultiPoint"):
        return gtype, None, None

    if gtype in ("LineString", "MultiLineString"):
        length_m = round(float(_GEOD.geometry_length(geom)), 2)
        return gtype, length_m, None

    if gtype in ("Polygon", "MultiPolygon"):
        area_m2, perim_m = _GEOD.geometry_area_perimeter(geom)
        return gtype, round(float(perim_m), 2), round(abs(float(area_m2)), 2)

    area_m2, perim_m = _GEOD.geometry_area_perimeter(geom)
    length_m = float(_GEOD.geometry_length(geom)) + float(perim_m)
    return (
        gtype,
        round(length_m, 2) if length_m else None,
        round(abs(float(area_m2)), 2) if area_m2 else None,
    )


def metrics_from_geojson(geojson_geom: Optional[dict[str, Any]]) -> tuple[Optional[str], Optional[float], Optional[float]]:
    """محاسبه طول و مساحت از روی دیکشنری هندسه GeoJSON."""
    if not geojson_geom:
        return None, None, None
    try:
        shp = shapely_shape(geojson_geom)
        return metrics_from_shape(shp)
    except Exception:
        return geojson_geom.get("type"), None, None
