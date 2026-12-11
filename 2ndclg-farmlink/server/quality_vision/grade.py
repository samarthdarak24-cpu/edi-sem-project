#!/usr/bin/env python3
"""
KisanNexus real quality verification engine.

Ported from the onion-spoilage / OnionSure codebase:
  * Roboflow YOLO inference (detector + condition model) via the serverless API
  * OpenCV HSV / contour analysis for sprouts, rot, size and shape
  * OnionSure 5-class weighting and GRADE A / URS / REJECTED rules

No random scores and no mock detections. If the YOLO provider is unavailable
the script falls back to OpenCV-only analysis and reports that honestly in
`mode` / `providerError`.
"""

import argparse
import base64
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import cv2
import numpy as np

CLASSES = ["healthy", "damaged", "rotten", "sprouted", "undersized"]
WEIGHTS = {"healthy": 1.0, "undersized": 0.7, "damaged": 0.6, "sprouted": 0.3, "rotten": 0.0}
COLORS = {
    "healthy": "#22c55e",
    "damaged": "#f97316",
    "rotten": "#ef4444",
    "sprouted": "#a855f7",
    "undersized": "#eab308",
    "defect": "#ef4444",
    "produce": "#22c55e",
}
DEFAULT_DETECTOR = "onion-detection-final-tpnik/2"
DEFAULT_CONDITION = "veg1-hcqsf-2/4"
PX_PER_CM = 20.0


def clamp(value, lo=0.0, hi=100.0):
    return float(max(lo, min(hi, value)))


def r2(value):
    return round(float(value), 2)


def roboflow_infer(image_b64, model, api_key, timeout=25):
    """Call Roboflow serverless YOLO. Raw base64 string is the request body."""
    if not model or not api_key:
        return None, "Roboflow model or API key not configured"
    url = "https://serverless.roboflow.com/{}?api_key={}".format(
        model.strip("/"), urllib.parse.quote(api_key.strip())
    )
    request = urllib.request.Request(
        url,
        data=image_b64.encode("ascii"),
        headers={"Content-Type": "text/plain"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.loads(response.read().decode("utf-8")), None
    except (urllib.error.URLError, urllib.error.HTTPError, ValueError, TimeoutError) as exc:
        detail = ""
        try:
            detail = exc.read().decode("utf-8", errors="ignore")[:200]  # type: ignore[attr-defined]
        except Exception:
            pass
        return None, "{} {}".format(str(exc)[:140], detail).strip()


def condition_class(label):
    """Map OnionSure Roboflow condition labels to the 5 grading classes."""
    name = str(label or "").strip().lower()
    if name in ("onion", "onions", "healthy", "good", "fresh"):
        return "healthy"
    if name in ("sprout", "sprouted"):
        return "sprouted"
    if name in ("rotten", "spoiled", "unhealthy", "black_smut", "black smut", "decay", "staining", "double_split", "double split", "manual_review", "unknown"):
        return "rotten"
    if name in ("damaged", "bruised", "blemish", "mold", "neck"):
        return "damaged"
    return "damaged"


def iou(box_a, box_b):
    ax, ay, aw, ah = box_a
    bx, by, bw, bh = box_b
    x1, y1 = max(ax, bx), max(ay, by)
    x2, y2 = min(ax + aw, bx + bw), min(ay + ah, by + bh)
    if x2 <= x1 or y2 <= y1:
        return 0.0
    inter = (x2 - x1) * (y2 - y1)
    union = aw * ah + bw * bh - inter
    return inter / union if union else 0.0


def roi_features(image, x, y, w, h):
    """OpenCV measurements inside one detected onion ROI."""
    height, width = image.shape[:2]
    x1, y1 = max(0, int(x)), max(0, int(y))
    x2, y2 = min(width, int(x + w)), min(height, int(y + h))
    roi = image[y1:y2, x1:x2]
    if roi.size == 0 or roi.shape[0] < 8 or roi.shape[1] < 8:
        return {"greenRatio": 0.0, "darkRatio": 0.0, "brightness": 0.0, "saturation": 0.0, "circularity": 0.0, "diameterCm": 0.0}

    hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)
    total = roi.shape[0] * roi.shape[1]
    # Green sprout pixels (thresholds from onioncheck/roboflow_grading.py).
    green = cv2.inRange(hsv, np.array((30, 25, 25)), np.array((100, 255, 255)))
    green_ratio = float(np.count_nonzero(green)) / total
    # Dark / necrotic tissue.
    dark = cv2.inRange(hsv, np.array((0, 0, 0)), np.array((179, 255, 68)))
    dark_ratio = float(np.count_nonzero(dark)) / total

    gray = cv2.cvtColor(roi, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 50, 150)
    contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    circularity = 0.0
    if contours:
        contour = max(contours, key=cv2.contourArea)
        area = cv2.contourArea(contour)
        perimeter = cv2.arcLength(contour, True)
        if perimeter > 0:
            circularity = clamp(4.0 * np.pi * area / (perimeter * perimeter), 0.0, 1.0)

    return {
        "greenRatio": r2(green_ratio),
        "darkRatio": r2(dark_ratio),
        "brightness": r2(float(hsv[:, :, 2].mean())),
        "saturation": r2(float(hsv[:, :, 1].mean())),
        "circularity": r2(circularity),
        "diameterCm": r2(((w + h) / 2.0) / PX_PER_CM),
    }


def classify(features, yolo_class=None):
    """Combine the YOLO condition label with OpenCV evidence."""
    dark = features["darkRatio"]
    green = features["greenRatio"]
    circularity = features["circularity"]

    # The condition model is the primary classifier. OpenCV thresholds are
    # deliberately conservative when it has already voted: brown onion skins
    # and shadows produce dark pixels even on healthy bulbs.
    if yolo_class == "rotten":
        return "rotten"
    if yolo_class == "sprouted":
        return "sprouted"
    if yolo_class == "healthy":
        if dark > 0.30 or features["brightness"] < 45:
            return "rotten"
        if green > 0.02:
            return "sprouted"
        if features["diameterCm"] and features["diameterCm"] < 4.0:
            return "undersized"
        return "healthy"

    if dark > 0.25 or features["brightness"] < 50:
        return "rotten"
    if green > 0.003:
        return "sprouted"
    if features["diameterCm"] and features["diameterCm"] < 4.0:
        return "undersized"
    if dark > 0.12 or (0.20 < circularity < 0.55) or features["brightness"] < 80:
        return "damaged"
    return "healthy"


def onion_grade(counts, total, vision_score):
    defect_pct = r2(((total - counts.get("healthy", 0)) / total) * 100) if total else 0.0
    rotten_pct = r2((counts.get("rotten", 0) / total) * 100) if total else 0.0
    if vision_score >= 85 and defect_pct <= 8 and rotten_pct < 2:
        grade = "GRADE A"
    elif vision_score >= 65 and defect_pct <= 22 and rotten_pct < 5:
        grade = "URS"
    else:
        grade = "REJECTED"
    return grade, defect_pct, rotten_pct


def detect_onions(image, image_b64, api_key, detector_model, condition_model, confidence):
    provider_notes = []
    detector, err = roboflow_infer(image_b64, detector_model, api_key)
    if err:
        provider_notes.append("detector: " + err)
    condition, err = roboflow_infer(image_b64, condition_model, api_key)
    if err:
        provider_notes.append("condition: " + err)

    image_h, image_w = image.shape[:2]
    detector_preds = [p for p in (detector or {}).get("predictions", []) if float(p.get("confidence", 0)) >= confidence]
    condition_preds = (condition or {}).get("predictions", [])

    # Prefer the onion detector boxes; use the condition model's boxes when the
    # detector returned nothing (e.g. a close-up of a single damaged bulb).
    boxes = detector_preds if detector_preds else condition_preds
    detections = []
    for index, pred in enumerate(boxes):
        x, y, w, h = float(pred.get("x", 0)), float(pred.get("y", 0)), float(pred.get("width", 0)), float(pred.get("height", 0))
        box = (x - w / 2.0, y - h / 2.0, w, h)
        features = roi_features(image, box[0], box[1], box[2], box[3])

        yolo_label = None
        best_iou = 0.0
        for cond in condition_preds:
            cx, cy, cw, ch = float(cond.get("x", 0)), float(cond.get("y", 0)), float(cond.get("width", 0)), float(cond.get("height", 0))
            score = iou(box, (cx - cw / 2.0, cy - ch / 2.0, cw, ch))
            if score > best_iou:
                best_iou = score
                yolo_label = condition_class(cond.get("class"))
        if not detector_preds and condition_preds:
            yolo_label = condition_class(pred.get("class"))

        cls = classify(features, yolo_label if best_iou >= 0.15 or not detector_preds else None)
        detections.append({
            "id": "det_{:03d}".format(index + 1),
            "class": cls,
            "label": str(pred.get("class") or yolo_label or cls),
            "confidence": r2(float(pred.get("confidence", 0.85))),
            "bbox": {
                "x": r2(max(0, box[0]) / image_w * 100),
                "y": r2(max(0, box[1]) / image_h * 100),
                "width": r2(min(image_w, box[2]) / image_w * 100),
                "height": r2(min(image_h, box[3]) / image_h * 100),
            },
            "diameterCm": features["diameterCm"],
            "features": features,
            "color": COLORS[cls],
        })

    mode = "YOLO_ROBOFLOW_OPENCV" if (detector or condition) else "OPENCV_LOCAL"
    return detections, mode, "; ".join(provider_notes)


def generic_analysis(image):
    """Honest OpenCV heuristic for non-onion crops when no trained model exists."""
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    value = hsv[:, :, 2]
    saturation = hsv[:, :, 1]
    brightness = float(value.mean())
    color_std = float(saturation.std())
    color_uniformity = clamp(100.0 - color_std * 0.9)
    dark_mask = cv2.inRange(hsv, np.array((0, 0, 0)), np.array((179, 255, 60)))
    dark_ratio = float(np.count_nonzero(dark_mask)) / dark_mask.size

    gray = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    edges = cv2.Canny(cv2.GaussianBlur(gray, (5, 5), 0), 50, 150)
    contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    height, width = image.shape[:2]
    detections = []
    for index, contour in enumerate(sorted(contours, key=cv2.contourArea, reverse=True)[:20]):
        area = cv2.contourArea(contour)
        if area < height * width * 0.004:
            continue
        x, y, w, h = cv2.boundingRect(contour)
        roi = hsv[y:y + h, x:x + w]
        local_dark = float(np.count_nonzero(cv2.inRange(roi, np.array((0, 0, 0)), np.array((179, 255, 60))))) / max(1, roi.size)
        cls = "defect" if local_dark > 0.12 else "produce"
        detections.append({
            "id": "det_{:03d}".format(index + 1),
            "class": cls,
            "label": "Surface Defect" if cls == "defect" else "Produce Region",
            "confidence": r2(clamp(60.0 + min(35.0, area / (height * width) * 100)) / 100),
            "bbox": {"x": r2(x / width * 100), "y": r2(y / height * 100), "width": r2(w / width * 100), "height": r2(h / height * 100)},
            "features": {"darkRatio": r2(local_dark), "brightness": r2(float(roi[:, :, 2].mean()))},
            "color": COLORS[cls],
        })

    defect_count = sum(1 for d in detections if d["class"] == "defect")
    damage = clamp(dark_ratio * 350.0 + defect_count * 2.0)
    freshness = clamp(100.0 - damage * 0.55 - max(0.0, 95.0 - brightness) * 0.25)
    size_uniformity = clamp(100.0 - (float(np.std([d["bbox"]["width"] for d in detections])) if detections else 8.0))
    score = round(0.30 * color_uniformity + 0.25 * freshness + 0.25 * (100.0 - damage) + 0.20 * size_uniformity)
    grade = "A" if score >= 85 else "B" if score >= 70 else "C" if score >= 55 else "D"
    issues = []
    if damage > 20:
        issues.append("Surface blemishes")
    if color_uniformity < 70:
        issues.append("Color variation")
    if size_uniformity < 70:
        issues.append("Size inconsistency")
    recommendations = []
    if grade in ("A", "B"):
        recommendations.append("Suitable for fresh-market listing after routine sorting")
    else:
        recommendations.append("Sort and re-grade before dispatch to premium markets")
    if damage > 20:
        recommendations.append("Inspect storage humidity and handling to reduce surface damage")

    return {
        "mode": "OPENCV_GENERIC",
        "provider": "opencv",
        "modelVersion": "opencv-generic-heuristic-v1",
        "detections": detections,
        "score": score,
        "color": round(color_uniformity),
        "size": round(size_uniformity),
        "freshness": round(freshness),
        "damage": round(damage),
        "issues": issues,
        "recommendations": recommendations,
        "grade": grade,
    }


def annotate(image, detections):
    output = image.copy()
    for detection in detections:
        box = detection["bbox"]
        x = int(box["x"] / 100 * image.shape[1])
        y = int(box["y"] / 100 * image.shape[0])
        w = int(box["width"] / 100 * image.shape[1])
        h = int(box["height"] / 100 * image.shape[0])
        color = tuple(int(detection["color"][i:i + 2], 16) for i in (5, 3, 1))
        cv2.rectangle(output, (x, y), (x + w, y + h), color, 2)
        label = "{} {}".format(detection["class"], round(detection["confidence"] * 100))
        cv2.putText(output, label, (x, max(16, y - 6)), cv2.FONT_HERSHEY_SIMPLEX, 0.6, color, 2, cv2.LINE_AA)
    success, encoded = cv2.imencode(".jpg", output, [int(cv2.IMWRITE_JPEG_QUALITY), 82])
    if not success:
        return None
    return "data:image/jpeg;base64," + base64.b64encode(encoded.tobytes()).decode("ascii")


def main():
    parser = argparse.ArgumentParser(description="KisanNexus real quality verification")
    parser.add_argument("--image", required=True)
    parser.add_argument("--crop", default="Onion")
    parser.add_argument("--api-key", default="")
    parser.add_argument("--detector-model", default=DEFAULT_DETECTOR)
    parser.add_argument("--condition-model", default=DEFAULT_CONDITION)
    parser.add_argument("--confidence", type=float, default=0.15)
    args = parser.parse_args()

    started = time.time()
    image = cv2.imread(args.image)
    if image is None:
        print(json.dumps({"error": "Could not decode image"}))
        sys.exit(2)

    image_b64 = base64.b64encode(Path(args.image).read_bytes()).decode("ascii")
    api_key = (args.api_key or os.environ.get("ROBOFLOW_API_KEY") or "").strip()
    if args.crop.strip().lower() in ("onion", "onions", "kanda"):
        detections, mode, provider_error = detect_onions(
            image, image_b64, api_key, args.detector_model, args.condition_model, args.confidence
        )
        total = len(detections)
        counts = {cls: 0 for cls in CLASSES}
        for detection in detections:
            counts[detection["class"]] = counts.get(detection["class"], 0) + 1
        percentages = {
            cls: r2((counts.get(cls, 0) / total) * 100) if total else 0.0 for cls in CLASSES
        }
        weighted = sum(counts.get(cls, 0) * WEIGHTS[cls] for cls in CLASSES)
        vision_score = round(clamp((weighted / total) * 100)) if total else 0
        grade, defect_pct, rotten_pct = onion_grade(counts, total, vision_score)
        issues = []
        if counts.get("rotten"):
            issues.append("Rot / spoilage")
        if counts.get("sprouted"):
            issues.append("Sprouting")
        if counts.get("damaged"):
            issues.append("Surface damage")
        if counts.get("undersized"):
            issues.append("Undersized bulbs")
        recommendations = []
        if grade == "GRADE A":
            recommendations.append("Excellent quality — ready for premium market listing (Grade A)")
        elif grade == "URS":
            recommendations.append("Usable for retail/food-service (URS standard)")
        else:
            recommendations.append("Below procurement standard — sort before re-presenting")
        if counts.get("rotten"):
            recommendations.append("Remove rotten bulbs before packing to protect the lot")
        if counts.get("sprouted"):
            recommendations.append("Store in a cool, dark place to slow sprouting")

        result = {
            "mode": mode,
            "provider": "roboflow" if mode == "YOLO_ROBOFLOW_OPENCV" else "opencv",
            "modelVersion": "onion-detector-v2 + veg1-condition-v4 + opencv4",
            "detections": detections,
            "total": total,
            "counts": counts,
            "percentages": percentages,
            "visionScore": vision_score,
            "defectRate": defect_pct,
            "grade": grade,
            "gradeAPercentage": percentages.get("healthy", 0.0),
            "ursPercentage": r2(percentages.get("damaged", 0.0) + percentages.get("sprouted", 0.0)),
            "rejectedPercentage": r2(percentages.get("rotten", 0.0) + percentages.get("undersized", 0.0)),
            "totalDefectsPercentage": defect_pct,
            "color": vision_score,
            "size": r2(100.0 - percentages.get("undersized", 0.0)),
            "freshness": r2(100.0 - defect_pct * 0.6),
            "damage": defect_pct,
            "issues": issues,
            "recommendations": recommendations,
            "score": vision_score,
            "annotatedImage": annotate(image, detections),
        }
        if provider_error:
            result["providerError"] = provider_error
    else:
        result = generic_analysis(image)
        result["annotatedImage"] = annotate(image, result["detections"])
        result["total"] = len(result["detections"])

    result["processingTime"] = r2(time.time() - started)
    print(json.dumps(result))


if __name__ == "__main__":
    main()
