"""Local extraction of text and common analytes from patient blood reports."""

from __future__ import annotations

import io
import os
import re
import shutil
import zipfile
from pathlib import Path
from typing import Any

MAX_REPORT_BYTES = 15 * 1024 * 1024
MAX_REPORT_TEXT_CHARS = 50_000
MAX_PDF_PAGES = 20
MAX_IMAGE_PIXELS = 40_000_000

SUPPORTED_EXTENSIONS = {
    ".bmp",
    ".docx",
    ".jpeg",
    ".jpg",
    ".pdf",
    ".png",
    ".tif",
    ".tiff",
    ".txt",
    ".webp",
}


class ReportUploadError(ValueError):
    """The uploaded report is invalid or uses an unsupported format."""


class OcrUnavailable(RuntimeError):
    """The local OCR engine or its Python dependencies are unavailable."""


LAB_ALIASES = {
    "Hemoglobin": ("hemoglobin", "haemoglobin", "hgb", "hb"),
    "Red blood cell count": ("red blood cell count", "rbc count", "rbc"),
    "White blood cell count": (
        "white blood cell count",
        "total leukocyte count",
        "wbc count",
        "tlc",
        "wbc",
    ),
    "Platelet count": ("platelet count", "platelets", "plt"),
    "Hematocrit": ("hematocrit", "haematocrit", "packed cell volume", "pcv"),
    "Mean corpuscular volume": ("mean corpuscular volume", "mcv"),
    "Mean corpuscular hemoglobin": ("mean corpuscular hemoglobin", "mch"),
    "Mean corpuscular hemoglobin concentration": (
        "mean corpuscular hemoglobin concentration",
        "mchc",
    ),
    "Red cell distribution width": ("red cell distribution width", "rdw"),
    "Fasting glucose": (
        "fasting blood glucose",
        "glucose (fasting)",
        "fasting glucose",
        "glucose fasting",
        "fbs",
    ),
    "HbA1c": ("glycated hemoglobin", "glycosylated hemoglobin", "hba1c", "a1c"),
    "Total cholesterol": ("total cholesterol", "cholesterol total"),
    "HDL cholesterol": ("hdl cholesterol", "hdl"),
    "LDL cholesterol": ("ldl cholesterol", "ldl"),
    "Triglycerides": ("triglycerides", "triglyceride", "tg"),
    "Creatinine": ("serum creatinine", "creatinine"),
    "Estimated glomerular filtration rate": (
        "estimated glomerular filtration rate",
        "egfr",
        "e gfr",
    ),
    "Blood urea nitrogen": ("blood urea nitrogen", "bun"),
    "Urea": ("serum urea", "urea"),
    "Alanine aminotransferase": ("alanine aminotransferase", "sgpt", "alt"),
    "Aspartate aminotransferase": ("aspartate aminotransferase", "sgot", "ast"),
    "Total bilirubin": ("total bilirubin", "bilirubin total"),
    "Albumin": ("serum albumin", "albumin"),
    "TSH": ("thyroid stimulating hormone", "tsh"),
    "Free T3": ("free triiodothyronine", "free t3", "ft3"),
    "Free T4": ("free thyroxine", "free t4", "ft4"),
    "Vitamin D": ("25-hydroxy vitamin d", "vitamin d", "25-oh vitamin d"),
    "Vitamin B12": ("vitamin b12", "vitamin b-12", "cobalamin"),
    "Sodium": ("serum sodium", "sodium", "na+"),
    "Potassium": ("serum potassium", "potassium", "k+"),
    "Calcium": ("serum calcium", "calcium"),
    "C-reactive protein": ("c-reactive protein", "crp"),
}

_NUMBER_PATTERN = r"[<>≤≥]?\s*-?\d[\d,]*(?:\.\d+)?"
_NUMBER_RE = re.compile(_NUMBER_PATTERN)
_REFERENCE_RE = re.compile(
    r"(?<![\d.])(?:\d[\d,.]*\s*(?:-|–|—|to)\s*\d[\d,.]*|"
    r"(?:<=|>=|<|>)\s*\d[\d,.]*)(?![\d.])",
    re.IGNORECASE,
)
_FLAG_RE = re.compile(r"(?<![A-Za-z])(HIGH|LOW|ABNORMAL|H|L)(?![A-Za-z])", re.IGNORECASE)
_GENERIC_ROW_RE = re.compile(
    r"^\s*(?P<label>[A-Za-z][A-Za-z0-9()/,% .+_-]{1,60}?)\s{2,}(?P<tail>.+)$"
)
_NON_RESULT_LABELS = (
    "address",
    "age",
    "collected",
    "date",
    "doctor",
    "lab",
    "name",
    "patient",
    "phone",
    "ref",
    "reference",
    "report",
    "result",
    "sample",
    "sex",
    "specimen",
    "test",
    "unit",
)
_ALIASES = sorted(
    (
        (alias, canonical)
        for canonical, aliases in LAB_ALIASES.items()
        for alias in aliases
    ),
    key=lambda item: len(item[0]),
    reverse=True,
)


def parse_numeric_value(value: str) -> float | None:
    match = _NUMBER_RE.fullmatch(value.strip())
    if not match:
        return None
    raw = re.sub(r"^[<>≤≥]\s*", "", match.group()).replace(",", "")
    try:
        return float(raw)
    except ValueError:
        return None


def _component_from_line(line: str, canonical: str, label_end: int) -> dict[str, Any] | None:
    value_match = _NUMBER_RE.search(line, label_end)
    if value_match is None:
        return None

    result_value = re.sub(r"\s+", "", value_match.group())
    tail = line[value_match.end():]
    reference_match = _REFERENCE_RE.search(tail)
    flag_match = _FLAG_RE.search(tail)
    unit_end = reference_match.start() if reference_match else len(tail)
    if flag_match and flag_match.start() < unit_end:
        unit_end = flag_match.start()
    unit = tail[:unit_end]
    unit = re.sub(r"^[\s:;,]+|[\s:;,]+$", "", unit)
    reference_range = reference_match.group().strip() if reference_match else ""

    flag = ""
    if flag_match:
        flag_token = flag_match.group().upper()
        flag = (
            "HIGH" if flag_token in ("H", "HIGH")
            else "LOW" if flag_token in ("L", "LOW")
            else "ABNORMAL"
        )

    return {
        "componentName": canonical,
        "resultValue": result_value,
        "numericValue": parse_numeric_value(result_value),
        "unit": unit,
        "referenceRange": reference_range,
        "flag": flag,
    }


def parse_lab_components(text: str) -> list[dict[str, Any]]:
    components = []
    for line in text.splitlines():
        cleaned = line.strip()
        if not cleaned:
            continue
        match = None
        canonical = None
        for alias, name in _ALIASES:
            candidate = re.search(
                rf"(?<![A-Za-z0-9]){re.escape(alias)}(?![A-Za-z0-9])",
                cleaned,
                re.IGNORECASE,
            )
            if candidate and (match is None or candidate.start() < match.start()):
                match = candidate
                canonical = name
        if match and canonical:
            component = _component_from_line(cleaned, canonical, match.end())
            if component:
                components.append(component)
            continue

        generic_match = _GENERIC_ROW_RE.match(cleaned)
        if not generic_match:
            continue
        label = generic_match.group("label").strip(" :-")
        if label.lower().startswith(_NON_RESULT_LABELS):
            continue
        component = _component_from_line(cleaned, label, generic_match.end("label"))
        if component:
            components.append(component)
    return components


def _ocr_image(image) -> str:
    try:
        import pytesseract
    except (ImportError, OSError) as exc:
        raise OcrUnavailable(
            "OCR dependencies could not be loaded. Check the Python environment and install the project requirements."
        ) from exc

    configured_command = os.getenv("TESSERACT_CMD")
    if configured_command:
        pytesseract.pytesseract.tesseract_cmd = configured_command
    elif not shutil.which("tesseract") and os.name == "nt":
        default_command = (
            Path(os.getenv("ProgramFiles", r"C:\Program Files"))
            / "Tesseract-OCR"
            / "tesseract.exe"
        )
        if default_command.is_file():
            pytesseract.pytesseract.tesseract_cmd = str(default_command)
    try:
        return pytesseract.image_to_string(image, config="--psm 6", timeout=30)
    except pytesseract.TesseractNotFoundError as exc:
        raise OcrUnavailable(
            "Tesseract OCR was not found. Install it locally or set the TESSERACT_CMD environment variable."
        ) from exc
    except RuntimeError as exc:
        raise OcrUnavailable("OCR timed out. Try a smaller or clearer report.") from exc
    except pytesseract.TesseractError as exc:
        raise OcrUnavailable("Tesseract could not process this report.") from exc


def _image_from_bytes(data: bytes):
    try:
        from PIL import Image, ImageOps, UnidentifiedImageError
    except ImportError as exc:
        raise OcrUnavailable("Pillow is missing. Install the project requirements.") from exc

    try:
        image = Image.open(io.BytesIO(data))
        if image.width * image.height > MAX_IMAGE_PIXELS:
            raise ReportUploadError("The image is too large to process.")
        image.load()
        return ImageOps.exif_transpose(image).convert("RGB")
    except ReportUploadError:
        raise
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as exc:
        raise ReportUploadError("The uploaded image is invalid or could not be decoded.") from exc


def extract_report_text(filename: str, data: bytes) -> str:
    extension = Path(filename).suffix.lower()
    if extension not in SUPPORTED_EXTENSIONS:
        raise ReportUploadError("Supported formats are PDF, DOCX, TXT, PNG, JPG, TIFF, BMP, and WEBP.")
    if not data:
        raise ReportUploadError("The uploaded file is empty.")
    if len(data) > MAX_REPORT_BYTES:
        raise ReportUploadError("The report must be 15 MB or smaller.")

    if extension == ".txt":
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError as exc:
            raise ReportUploadError("The text document must use UTF-8 encoding.") from exc
    elif extension == ".docx":
        try:
            from docx import Document
            from docx.opc.exceptions import PackageNotFoundError
        except ImportError as exc:
            raise OcrUnavailable("python-docx is missing. Install the project requirements.") from exc
        try:
            document = Document(io.BytesIO(data))
        except (PackageNotFoundError, ValueError, KeyError, zipfile.BadZipFile) as exc:
            raise ReportUploadError("The DOCX document is invalid or damaged.") from exc
        paragraphs = [paragraph.text for paragraph in document.paragraphs if paragraph.text.strip()]
        for table in document.tables:
            paragraphs.extend(
                "    ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                for row in table.rows
            )
        text = "\n".join(paragraphs)
    elif extension == ".pdf":
        try:
            import pypdfium2 as pdfium
        except ImportError as exc:
            raise OcrUnavailable("pypdfium2 is missing. Install the project requirements.") from exc
        try:
            document = pdfium.PdfDocument(data)
        except (ValueError, RuntimeError) as exc:
            raise ReportUploadError("The PDF file is invalid or damaged.") from exc
        if len(document) > MAX_PDF_PAGES:
            raise ReportUploadError(f"PDF reports are limited to {MAX_PDF_PAGES} pages.")
        pages = []
        try:
            for page_index in range(len(document)):
                page = document[page_index]
                text_page = page.get_textpage()
                try:
                    page_text = text_page.get_text_bounded().strip()
                    if len(page_text) < 40:
                        width, height = page.get_size()
                        scale = min(2, 3500 / max(width, height))
                        bitmap = page.render(scale=scale)
                        try:
                            image = bitmap.to_pil().convert("RGB")
                        finally:
                            bitmap.close()
                        page_text = _ocr_image(image).strip()
                    if page_text:
                        pages.append(page_text)
                finally:
                    text_page.close()
                    page.close()
        finally:
            document.close()
        text = "\n\n".join(pages)
    else:
        image = _image_from_bytes(data)
        text = _ocr_image(image)

    text = text.strip()
    if len(text) > MAX_REPORT_TEXT_CHARS:
        raise ReportUploadError("The extracted text is too long to save.")
    return text
