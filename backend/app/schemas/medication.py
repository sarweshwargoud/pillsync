from datetime import date, datetime
from typing import Any, Literal, Optional
from pydantic import BaseModel, ConfigDict, Field


MedicationCategory = Literal[
    "Blood Pressure",
    "Diabetes",
    "Thyroid",
    "Antibiotics",
    "Vitamins",
    "Heart",
    "Others",
]

FrequencyType = Literal[
    "once_daily",
    "twice_daily",
    "three_times_daily",
    "four_times_daily",
    "weekly",
    "as_needed",
    "custom",
]

FoodInstruction = Literal[
    "before_food",
    "after_food",
    "with_food",
    "empty_stomach",
    "any",
]


class ScheduleInput(BaseModel):
    time_of_day: str = Field(pattern=r"^\d{2}:\d{2}(:\d{2})?$")
    days_of_week: list[int] = Field(default_factory=lambda: [0, 1, 2, 3, 4, 5, 6], min_length=1)
    timezone: str = "UTC"
    is_active: bool = True


class ScheduleCreate(ScheduleInput):
    medication_id: str


class ScheduleUpdate(BaseModel):
    time_of_day: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}(:\d{2})?$")
    days_of_week: Optional[list[int]] = Field(default=None, min_length=1)
    timezone: Optional[str] = None
    is_active: Optional[bool] = None


class ScheduleSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    medication_id: str
    patient_id: str
    time_of_day: str
    days_of_week: list[int]
    timezone: str
    is_active: bool
    created_by: Optional[str] = None
    created_at: datetime


class MedicationCreate(BaseModel):
    patient_id: Optional[str] = None
    name: str = Field(min_length=1, max_length=120)
    category: MedicationCategory = "Others"
    dosage: str = Field(default="", max_length=60)
    dose_quantity: float = Field(default=1.0, gt=0, le=100)
    unit: str = Field(default="tablet", max_length=30)
    quantity_available: float = Field(default=0.0, ge=0, le=100000)
    frequency: FrequencyType = "once_daily"
    start_date: date
    end_date: Optional[date] = None
    food_instructions: FoodInstruction = "any"
    notes: Optional[str] = Field(default=None, max_length=1000)
    prescription_id: Optional[str] = None
    image_path: Optional[str] = None
    low_stock_days: int = Field(default=7, ge=0, le=90)
    refill_lead_days: int = Field(default=5, ge=0, le=60)
    is_active: bool = True
    times: Optional[list[str]] = None
    days_of_week: Optional[list[int]] = None
    timezone: str = "UTC"


class MedicationUpdate(BaseModel):
    name: Optional[str] = Field(default=None, min_length=1, max_length=120)
    category: Optional[MedicationCategory] = None
    dosage: Optional[str] = Field(default=None, max_length=60)
    dose_quantity: Optional[float] = Field(default=None, gt=0, le=100)
    unit: Optional[str] = Field(default=None, max_length=30)
    frequency: Optional[FrequencyType] = None
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    food_instructions: Optional[FoodInstruction] = None
    notes: Optional[str] = Field(default=None, max_length=1000)
    prescription_id: Optional[str] = None
    image_path: Optional[str] = None
    low_stock_days: Optional[int] = Field(default=None, ge=0, le=90)
    refill_lead_days: Optional[int] = Field(default=None, ge=0, le=60)
    is_active: Optional[bool] = None
    times: Optional[list[str]] = None
    days_of_week: Optional[list[int]] = None
    timezone: Optional[str] = None


class MedicationSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    patient_id: str
    name: str
    category: str
    image_path: Optional[str] = None
    dosage: str
    dose_quantity: float
    unit: str
    quantity_available: float
    initial_quantity: float
    frequency: str
    start_date: date
    end_date: Optional[date] = None
    food_instructions: str
    notes: Optional[str] = None
    prescription_id: Optional[str] = None
    low_stock_days: int
    refill_lead_days: int
    is_active: bool
    created_by: Optional[str] = None
    verified_by: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class DoseActionRequest(BaseModel):
    medication_id: str
    schedule_id: Optional[str] = None
    scheduled_for: datetime
    snooze_minutes: int = Field(default=15, ge=1, le=240)
    prevent_duplicate: bool = False


class DoseLogSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    medication_id: str
    schedule_id: Optional[str] = None
    patient_id: str
    scheduled_for: datetime
    status: str
    actual_time: Optional[datetime] = None
    snoozed_until: Optional[datetime] = None
    quantity_consumed: float
    source: str
    created_at: datetime
    updated_at: datetime


class StockUpdateRequest(BaseModel):
    medication_id: str
    mode: Literal["refill", "set", "purchase"] = "refill"
    amount: float = Field(ge=0, le=100000)
    note: Optional[str] = Field(default=None, max_length=500)


class StockAdjustmentSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    medication_id: str
    patient_id: str
    change_amount: float
    reason: str
    note: Optional[str] = None
    created_by: Optional[str] = None
    created_at: datetime


class RefillPredictionItem(BaseModel):
    medication: MedicationSchema
    scheduled_daily_use: float
    observed_daily_use: Optional[float] = None
    daily_use: float
    basis: str
    days_remaining: Optional[int] = None
    depletion_date: Optional[str] = None
    refill_date: Optional[str] = None
    status: str
    doses_per_day: float
    confidence: Optional[str] = None


class PrescriptionUpdateRequest(BaseModel):
    verification_status: Literal["pending", "processing", "needs_review", "verified", "failed", "rejected"]


class PrescriptionRecognizeRequest(BaseModel):
    prescription_id: str


class PrescriptionSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    patient_id: str
    uploaded_by: Optional[str] = None
    verified_by: Optional[str] = None
    file_path: Optional[str] = None
    file_name: Optional[str] = None
    mime_type: Optional[str] = None
    extracted_text: Optional[str] = None
    extracted_data: Optional[dict[str, Any]] = None
    verification_status: str
    error_message: Optional[str] = None
    uploaded_at: datetime
    verified_at: Optional[datetime] = None


class AssistantMessageInput(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=2000)


class AssistantChatRequest(BaseModel):
    messages: list[AssistantMessageInput] = Field(min_length=1, max_length=20)
