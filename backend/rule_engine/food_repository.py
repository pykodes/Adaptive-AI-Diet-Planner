import json
from pathlib import Path

from .schemas import Food


DATA_FILE = Path(__file__).parent / "data" / "foods.json"


def load_foods():
    with open(DATA_FILE, "r", encoding="utf-8") as file:
        records = json.load(file)
    return [Food(**record) for record in records]
