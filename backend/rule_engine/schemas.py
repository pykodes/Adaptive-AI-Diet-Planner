from dataclasses import dataclass, field


@dataclass
class UserProfile:
    age: int
    sex: str
    height: float
    weight: float
    activity: str
    goal: str
    diet: str
    diet_types: list = field(default_factory=list)
    state: str = "uttar pradesh"
    region: str = "auto"
    allergies: list = field(default_factory=list)
    medical_conditions: list = field(default_factory=list)
    preferred_cuisines: list = field(default_factory=list)
    excluded_foods: list = field(default_factory=list)
    pace: str = "easy"
    health_conditions: list = field(default_factory=list)
    activity_factor: float | None = None
    pregnancy_or_breastfeeding: bool = False
    eating_disorder_history: bool = False


@dataclass
class NutritionTargets:
    bmi: float
    bmr: float
    tdee: float
    daily_calories: float
    carbs_g: float
    protein_g: float
    fat_g: float


@dataclass
class Food:
    id: str
    name: str
    calories: float
    protein: float
    carbs: float
    fat: float
    diet_type: str
    allergens: list
    meal_types: list
    states: list = field(default_factory=list)
    regions: list = field(default_factory=list)
    cuisine: str = "pan_indian"
    category: str = "main"
    tags: list = field(default_factory=list)
