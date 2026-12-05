import io
import json
import os
import re
import wave
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.orm import Session
try:
    from vosk import KaldiRecognizer, Model
    VOSK_AVAILABLE = True
except ImportError:
    KaldiRecognizer = None
    Model = None
    VOSK_AVAILABLE = False

from app.database import get_db
from app.deps import get_current_user
from app.models import Location, Product, Stock

router = APIRouter(prefix="/voice", tags=["voice"])

MODEL_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "vosk-model"))
try:
    vosk_model = Model(MODEL_PATH) if VOSK_AVAILABLE and os.path.exists(MODEL_PATH) else None
except Exception:
    vosk_model = None

WORDS_TO_DIGITS = {
    "ноль": "0", "один": "1", "одна": "1", "первый": "1", "первая": "1", "первой": "1",
    "два": "2", "две": "2", "второй": "2", "вторая": "2", "второй": "2",
    "три": "3", "третий": "3", "третья": "3", "третьей": "3",
    "четыре": "4", "четвертый": "4", "пять": "5", "пятый": "5",
    "шесть": "6", "семь": "7", "восемь": "8", "девять": "9"
}

LAT_TO_CYR = {"A": "А", "B": "В", "C": "С", "E": "Е", "H": "Н", "K": "К", "M": "М", "O": "О", "P": "Р", "T": "Т", "X": "Х"}
CYR_TO_LAT = {v: k for k, v in LAT_TO_CYR.items()}


def parse_cell_candidates(text: str) -> list[str]:
    words = text.lower().replace("ё", "е").split()
    normalized = " ".join(WORDS_TO_DIGITS.get(w, w) for w in words).upper()
    match = re.search(r"([А-ЯA-Z])\s*[-–—]?\s*(\d+)\s*[-–—]?\s*(\d+)", normalized)
    if not match:
        return []
    letter, row, pos = match.group(1), match.group(2), match.group(3)
    return list(dict.fromkeys([
        f"{letter}-{row}-{pos}",
        f"{LAT_TO_CYR.get(letter, letter)}-{row}-{pos}",
        f"{CYR_TO_LAT.get(letter, letter)}-{row}-{pos}",
    ]))


@router.post("/recognize")
async def recognize_voice(file: UploadFile = File(...), db: Session = Depends(get_db), _user=Depends(get_current_user)):
    if not VOSK_AVAILABLE:
        raise HTTPException(status_code=503, detail="Голосовой модуль не установлен на сервере")
    if not vosk_model:
        raise HTTPException(status_code=503, detail="Модель Vosk не найдена в backend/vosk-model")

    audio_bytes = await file.read()
    try:
        wf = wave.open(io.BytesIO(audio_bytes), "rb")
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Неверный формат аудио (нужен WAV): {e}")

    rec = KaldiRecognizer(vosk_model, wf.getframerate())
    while True:
        data = wf.readframes(4000)
        if not data:
            break
        rec.AcceptWaveform(data)

    transcript = json.loads(rec.FinalResult()).get("text", "").strip()
    candidates = parse_cell_candidates(transcript)

    if not candidates:
        return {
            "transcript": transcript,
            "cell_id": None,
            "exists": False,
            "items": [],
            "speech": "Не удалось распознать адрес ячейки. Скажите, например: Остатки в ячейке А-1-1."
        }

    location = db.query(Location).filter(Location.id.in_(candidates)).first()
    if not location:
        cell_label = candidates[0]
        return {
            "transcript": transcript,
            "cell_id": cell_label,
            "exists": False,
            "items": [],
            "speech": f"Ячейка {cell_label} не найдена на складе."
        }

    stocks = db.query(Stock).filter(Stock.location_id == location.id, Stock.qty > 0).all()
    items = []
    for st in stocks:
        prod = db.get(Product, st.product_id)
        items.append({
            "name": prod.name if prod else st.product_id,
            "sku": prod.sku if prod else "",
            "qty": st.qty,
            "unit": prod.unit if prod else "шт."
        })

    speech = (
        f"В ячейке {location.id} находится: " + "; ".join(f"{i['name']}, {i['qty']} {i['unit']}" for i in items)
        if items else f"Ячейка {location.id} пуста."
    )

    return {
        "transcript": transcript,
        "cell_id": location.id,
        "exists": True,
        "items": items,
        "speech": speech
    }
