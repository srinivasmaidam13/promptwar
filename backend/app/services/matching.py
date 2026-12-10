import json
import math
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from app.core.config import get_settings
from app.db.database import get_conn

STOPWORDS = {
    "the", "a", "an", "and", "or", "in", "on", "at", "near", "with", "of",
    "to", "for", "was", "is", "it", "my", "this", "that", "lost", "found",
    "item", "please", "help", "missing",
}

SYNONYM_GROUPS = [
    {"wallet", "billfold", "bifold", "cardholder", "purse"},
    {"laptop", "macbook", "notebook", "computer", "thinkpad"},
    {"phone", "iphone", "smartphone", "mobile", "pixel", "galaxy"},
    {"earbuds", "airpods", "headphones", "earphones", "buds"},
    {"keys", "keychain", "lanyard", "fob", "keycard"},
    {"bag", "backpack", "rucksack", "tote", "satchel", "duffel"},
    {"jacket", "coat", "hoodie", "sweater", "pullover"},
    {"glasses", "eyeglasses", "sunglasses", "spectacles"},
    {"bottle", "flask", "hydroflask", "thermos", "tumbler"},
    {"id", "badge", "card", "pass", "license"},
]

_SYNONYM_MAP: Dict[str, str] = {}
for idx, group in enumerate(SYNONYM_GROUPS):
    canonical = f"syn_{idx}"
    for word in group:
        _SYNONYM_MAP[word] = canonical

COMPATIBLE_CATEGORIES = {
    ("Wallets", "ID Cards"): 0.55,
    ("ID Cards", "Wallets"): 0.55,
    ("Wallets", "Accessories"): 0.45,
    ("Accessories", "Wallets"): 0.45,
    ("Bags", "Clothing"): 0.35,
    ("Keys", "Accessories"): 0.50,
    ("Accessories", "Keys"): 0.50,
    ("Electronics", "Accessories"): 0.35,
    ("Accessories", "Electronics"): 0.35,
}

NL_CATEGORY_KEYWORDS = {
    "Electronics": ["laptop", "macbook", "phone", "iphone", "charger", "airpods", "earbuds", "ipad", "tablet", "headphones", "camera", "electronics", "usb"],
    "Wallets": ["wallet", "billfold", "bifold", "purse", "cardholder"],
    "ID Cards": ["id", "student card", "badge", "passport", "license", "pass"],
    "Keys": ["key", "keys", "lanyard", "fob", "keychain"],
    "Bags": ["backpack", "bag", "tote", "satchel", "duffel"],
    "Books": ["book", "textbook", "notebook", "binder", "journal"],
    "Clothing": ["jacket", "hoodie", "coat", "scarf", "hat", "cap", "sweater"],
    "Accessories": ["watch", "glasses", "sunglasses", "ring", "bracelet", "umbrella", "bottle", "flask"],
}

NL_COLORS = ["black", "navy", "blue", "silver", "white", "red", "brown", "tan", "green", "gold", "charcoal", "gray", "grey"]

PII_PATTERNS = [
    (re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b"), "[redacted-email]"),
    (re.compile(r"\b(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}\b"), "[redacted-phone]"),
]


def redact_pii(text: str) -> Tuple[str, bool]:
    """Scrub emails and phone numbers from relay chat messages."""
    redacted = False
    cleaned = text
    for pattern, token in PII_PATTERNS:
        new_text, count = pattern.subn(token, cleaned)
        if count > 0:
            redacted = True
            cleaned = new_text
    return cleaned, redacted


def get_matching_config() -> Dict[str, float]:
    settings = get_settings()
    defaults = {
        "weight_image": settings.weight_image,
        "weight_description": settings.weight_description,
        "weight_location": settings.weight_location,
        "weight_time": settings.weight_time,
        "weight_category": settings.weight_category,
        "threshold_strong": settings.threshold_strong,
        "threshold_possible": settings.threshold_possible,
        "threshold_weak": settings.threshold_weak,
    }
    try:
        with get_conn() as conn:
            row = conn.execute("SELECT value FROM system_settings WHERE key = 'matching_config'").fetchone()
            if row:
                parsed = json.loads(row["value"])
                defaults.update({k: float(v) for k, v in parsed.items() if k in defaults})
    except (ValueError, TypeError, AttributeError):
        pass
    return defaults


def cosine_similarity(vec_a: Optional[List[float]], vec_b: Optional[List[float]]) -> float:
    if not vec_a or not vec_b:
        return 50.0
    a = np.asarray(vec_a, dtype=np.float32)
    b = np.asarray(vec_b, dtype=np.float32)
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom < 1e-8:
        return 0.0
    sim = float(np.dot(a, b) / denom)
    return round(max(0.0, min(100.0, sim * 100.0)), 2)


def multi_image_similarity(embs_a: List[List[float]], embs_b: List[List[float]]) -> float:
    """Compare all uploaded angles/photos between two reports and return best-pair + consensus score."""
    if not embs_a or not embs_b:
        return 50.0
    scores = [cosine_similarity(a, b) for a in embs_a for b in embs_b]
    if not scores:
        return 50.0
    best = max(scores)
    avg = sum(scores) / len(scores)
    return round(0.8 * best + 0.2 * avg, 2)


def _tokenize(text: str) -> set[str]:
    raw_tokens = set(re.findall(r"[a-z0-9]+", text.lower()))
    expanded: set[str] = set()
    for t in raw_tokens:
        if len(t) <= 1 or t in STOPWORDS:
            continue
        expanded.add(t)
        if t in _SYNONYM_MAP:
            expanded.add(_SYNONYM_MAP[t])
    return expanded


def description_similarity(text_a: str, text_b: str) -> float:
    ta = _tokenize(text_a)
    tb = _tokenize(text_b)
    if not ta or not tb:
        return 30.0
    inter = ta & tb
    union = ta | tb
    jaccard = len(inter) / max(1, len(union))
    overlap = len(inter) / max(1, min(len(ta), len(tb)))
    score = (0.55 * overlap + 0.45 * jaccard) * 100.0
    return round(max(0.0, min(100.0, score)), 2)


def haversine_meters(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371000.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    a = min(1.0, max(0.0, a))
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def location_similarity(
    lat1: Optional[float],
    lon1: Optional[float],
    loc1: str,
    lat2: Optional[float],
    lon2: Optional[float],
    loc2: str,
) -> Tuple[float, Optional[float]]:
    if lat1 is not None and lon1 is not None and lat2 is not None and lon2 is not None:
        dist_m = haversine_meters(lat1, lon1, lat2, lon2)
        score = 100.0 * math.exp(-dist_m / 1000.0)
        return round(max(0.0, min(100.0, score)), 2), round(dist_m, 1)
    return description_similarity(loc1, loc2), None


def time_similarity(ts_a: str, ts_b: str) -> Tuple[float, Optional[float]]:
    try:
        dt_a = datetime.fromisoformat(ts_a.replace("Z", "+00:00"))
        dt_b = datetime.fromisoformat(ts_b.replace("Z", "+00:00"))
        hours = (dt_b - dt_a).total_seconds() / 3600.0
        if hours < 0:
            return 0.0, round(abs(hours), 1)
        score = 100.0 * math.exp(-hours / 60.0)
        return round(max(0.0, min(100.0, score)), 2), round(hours, 1)
    except (ValueError, TypeError, AttributeError):
        return 50.0, None


def category_similarity(cat_a: str, cat_b: str) -> float:
    if cat_a == cat_b:
        return 100.0
    return round(COMPATIBLE_CATEGORIES.get((cat_a, cat_b), 0.15) * 100.0, 2)


def classify_confidence(score: float, cfg: Dict[str, float]) -> str:
    if score >= cfg["threshold_strong"]:
        return "Strong potential match"
    if score >= cfg["threshold_possible"]:
        return "Possible match"
    if score >= cfg["threshold_weak"]:
        return "Weak match"
    return "Below threshold"


def compute_weighted_match(
    lost: Dict[str, Any],
    found: Dict[str, Any],
    lost_embeddings: List[List[float]] | Optional[List[float]],
    found_embeddings: List[List[float]] | Optional[List[float]],
    cfg: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    cfg = cfg or get_matching_config()

    embs_l = lost_embeddings if isinstance(lost_embeddings, list) and lost_embeddings and isinstance(lost_embeddings[0], list) else ([lost_embeddings] if lost_embeddings else [])
    embs_f = found_embeddings if isinstance(found_embeddings, list) and found_embeddings and isinstance(found_embeddings[0], list) else ([found_embeddings] if found_embeddings else [])

    img_score = multi_image_similarity(embs_l, embs_f)  # type: ignore[arg-type]
    desc_score = description_similarity(
        f"{lost['item_name']} {lost['description']} {lost.get('distinguishing_characteristics', '')}",
        f"{found['item_name']} {found['description']}",
    )
    loc_score, dist_m = location_similarity(
        lost.get("latitude"),
        lost.get("longitude"),
        lost.get("last_known_location", ""),
        found.get("latitude"),
        found.get("longitude"),
        found.get("discovery_location", ""),
    )
    t_score, hours_diff = time_similarity(lost["lost_at"], found["found_at"])
    cat_score = category_similarity(lost["category"], found["detected_category"])

    overall = (
        img_score * cfg["weight_image"]
        + desc_score * cfg["weight_description"]
        + loc_score * cfg["weight_location"]
        + t_score * cfg["weight_time"]
        + cat_score * cfg["weight_category"]
    )
    overall = round(max(0.0, min(100.0, overall)), 1)
    tier = classify_confidence(overall, cfg)

    raw_l = {t for t in re.findall(r"[a-z0-9]+", f"{lost['item_name']} {lost['description']}".lower()) if len(t) > 1 and t not in STOPWORDS}
    raw_f = {t for t in re.findall(r"[a-z0-9]+", f"{found['item_name']} {found['description']}".lower()) if len(t) > 1 and t not in STOPWORDS}
    shared_tokens = sorted(raw_l & raw_f)

    characteristics: List[str] = []
    if shared_tokens:
        characteristics.append(f"Shared descriptors: {', '.join(shared_tokens[:5])}")
    if len(embs_l) > 1 or len(embs_f) > 1:
        characteristics.append(f"Multi-angle photo scan ({len(embs_l)}x{len(embs_f)} views)")
    if dist_m is not None:
        characteristics.append(f"Campus proximity: {dist_m}m apart")
    if hours_diff is not None:
        characteristics.append(f"Temporal delta: {hours_diff}h")
    if lost["category"] == found["detected_category"]:
        characteristics.append(f"Exact category match: {lost['category']}")

    explanation = (
        f"Overall {overall}% ({tier}) — Visual {img_score}%, "
        f"Description {desc_score}%, Location {loc_score}%, "
        f"Time {t_score}%, Category {cat_score}%."
    )

    return {
        "overall_score": overall,
        "image_score": img_score,
        "description_score": desc_score,
        "location_score": loc_score,
        "time_score": t_score,
        "category_score": cat_score,
        "confidence_tier": tier,
        "explanation": explanation,
        "matching_characteristics": characteristics,
        "distance_meters": dist_m,
        "hours_diff": hours_diff,
    }


def simulate_weighted_match(
    match_row: Dict[str, Any],
    weights: Dict[str, float],
    cfg: Optional[Dict[str, float]] = None,
) -> Dict[str, Any]:
    """Recompute match score & confidence tier under custom What-If weights."""
    cfg = cfg or get_matching_config()
    total_w = (
        weights["weight_image"]
        + weights["weight_description"]
        + weights["weight_location"]
        + weights["weight_time"]
        + weights["weight_category"]
    )
    norm = total_w if total_w > 0 else 1.0
    simulated = (
        match_row["image_score"] * (weights["weight_image"] / norm)
        + match_row["description_score"] * (weights["weight_description"] / norm)
        + match_row["location_score"] * (weights["weight_location"] / norm)
        + match_row["time_score"] * (weights["weight_time"] / norm)
        + match_row["category_score"] * (weights["weight_category"] / norm)
    )
    simulated = round(max(0.0, min(100.0, simulated)), 1)
    return {
        "simulated_score": simulated,
        "original_score": match_row["overall_score"],
        "delta": round(simulated - match_row["overall_score"], 1),
        "simulated_tier": classify_confidence(simulated, cfg),
    }


def parse_natural_language_query(query: str) -> Dict[str, Any]:
    """Extract structured intent (category, colors, location hints, timeframe) from natural language."""
    q_lower = query.lower().strip()
    detected_categories: List[str] = []
    for cat, kws in NL_CATEGORY_KEYWORDS.items():
        if any(re.search(rf"\b{re.escape(kw)}\b", q_lower) for kw in kws):
            detected_categories.append(cat)

    detected_colors = [c for c in NL_COLORS if re.search(rf"\b{re.escape(c)}\b", q_lower)]

    timeframe_hours: Optional[int] = None
    timeframe_label: Optional[str] = None
    if "today" in q_lower:
        timeframe_hours = 24
        timeframe_label = "Last 24h"
    elif "yesterday" in q_lower:
        timeframe_hours = 48
        timeframe_label = "Last 48h"
    elif "this week" in q_lower or "past week" in q_lower:
        timeframe_hours = 168
        timeframe_label = "Last 7 days"

    location_hints = [
        loc for loc in ["library", "union", "commons", "turing", "engineering", "recreation", "gym", "security", "cafeteria", "quad", "lab"]
        if loc in q_lower
    ]

    tokens = _tokenize(query)
    cutoff_iso = (
        (datetime.now(timezone.utc) - timedelta(hours=timeframe_hours)).isoformat()
        if timeframe_hours
        else None
    )

    return {
        "raw": query,
        "categories": detected_categories,
        "colors": detected_colors,
        "location_hints": location_hints,
        "timeframe_label": timeframe_label,
        "cutoff_iso": cutoff_iso,
        "tokens": tokens,
    }
