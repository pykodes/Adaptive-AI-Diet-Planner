STATE_REGIONS = {
    "punjab": "north", "haryana": "north", "himachal pradesh": "north",
    "uttarakhand": "north", "uttar pradesh": "north", "rajasthan": "north",
    "delhi": "north", "jammu and kashmir": "north", "ladakh": "north",
    "chandigarh": "north",
    "tamil nadu": "south", "kerala": "south", "karnataka": "south",
    "andhra pradesh": "south", "telangana": "south", "puducherry": "south",
    "lakshadweep": "south",
    "bihar": "east", "jharkhand": "east", "west bengal": "east", "odisha": "east",
    "andaman and nicobar islands": "east",
    "maharashtra": "west", "gujarat": "west", "goa": "west",
    "dadra and nagar haveli and daman and diu": "west",
    "madhya pradesh": "central", "chhattisgarh": "central",
    "assam": "northeast", "sikkim": "northeast", "arunachal pradesh": "northeast",
    "nagaland": "northeast", "manipur": "northeast", "mizoram": "northeast",
    "tripura": "northeast", "meghalaya": "northeast",
}


def normalize_state(state):
    return str(state or "").strip().lower()


def get_region(state):
    normalized = normalize_state(state)
    if normalized not in STATE_REGIONS:
        raise ValueError(f"Unsupported Indian state or UT: {state}")
    return STATE_REGIONS[normalized]


def get_user_region(user):
    if getattr(user, "region", "auto") and str(user.region).lower() != "auto":
        return str(user.region).strip().lower()
    return get_region(user.state)
