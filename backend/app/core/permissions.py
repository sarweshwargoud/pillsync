from typing import Iterable, Optional

ALL_CAREGIVER_PERMISSIONS: tuple[str, ...] = (
    "view_profile",
    "view_medications",
    "add_medications",
    "upload_prescriptions",
    "scan_medicines",
    "create_schedules",
    "edit_medications",
    "log_doses",
    "view_history",
    "view_analytics",
    "manage_refills",
    "receive_notifications",
    "manage_caregivers",
)

PERMISSION_METADATA: dict[str, dict[str, str]] = {
    "view_profile": {"label": "View patient profile", "category": "read"},
    "view_medications": {"label": "View medication list", "category": "read"},
    "add_medications": {"label": "Add medicines", "category": "clinical"},
    "upload_prescriptions": {"label": "Upload prescriptions", "category": "clinical"},
    "scan_medicines": {"label": "Scan prescriptions & medicines", "category": "clinical"},
    "create_schedules": {"label": "Create & update medication schedules", "category": "clinical"},
    "edit_medications": {"label": "Edit medicine status & notes", "category": "clinical"},
    "log_doses": {"label": "Mark doses as Taken, Missed or Snoozed", "category": "tracking"},
    "view_history": {"label": "View medication history", "category": "read"},
    "view_analytics": {"label": "View adherence reports", "category": "read"},
    "manage_refills": {"label": "Manage stock & refill information", "category": "inventory"},
    "receive_notifications": {"label": "Receive patient alerts & notifications", "category": "notifications"},
    "manage_caregivers": {"label": "Manage other caregiver assignments", "category": "admin"},
}

DEFAULT_VIEW_ONLY_PERMISSIONS: list[str] = [
    "view_profile",
    "view_medications",
    "view_history",
    "view_analytics",
    "receive_notifications",
]

DEFAULT_ASSISTED_PERMISSIONS: list[str] = [
    "view_profile",
    "view_medications",
    "add_medications",
    "upload_prescriptions",
    "scan_medicines",
    "create_schedules",
    "edit_medications",
    "log_doses",
    "view_history",
    "view_analytics",
    "manage_refills",
    "receive_notifications",
]

RELATIONSHIP_OPTIONS: tuple[str, ...] = (
    "Son",
    "Daughter",
    "Spouse",
    "Parent",
    "Relative",
    "Professional Caregiver",
    "Other",
)


def normalize_permissions(perms: Optional[Iterable[str]], can_manage_stock: Optional[bool] = None) -> list[str]:
    """Validate and normalize a permission list while keeping manage_refills aligned."""
    valid = set(ALL_CAREGIVER_PERMISSIONS)
    cleaned = [p for p in (perms or []) if p in valid]
    if can_manage_stock is True and "manage_refills" not in cleaned:
        cleaned.append("manage_refills")
    elif can_manage_stock is False:
        cleaned = [p for p in cleaned if p != "manage_refills"]

    if cleaned and "view_profile" not in cleaned:
        cleaned.insert(0, "view_profile")
    if any(
        p in cleaned
        for p in (
            "add_medications",
            "upload_prescriptions",
            "scan_medicines",
            "create_schedules",
            "edit_medications",
            "log_doses",
            "manage_refills",
        )
    ) and "view_medications" not in cleaned:
        cleaned.insert(1 if "view_profile" in cleaned else 0, "view_medications")

    seen: set[str] = set()
    ordered: list[str] = []
    for p in cleaned:
        if p not in seen:
            seen.add(p)
            ordered.append(p)
    return ordered


def effective_permissions(assignment) -> list[str]:
    """Derive effective permissions for an assignment, preserving legacy rows."""
    raw = getattr(assignment, "permissions", None)
    if raw is None:
        base = list(DEFAULT_VIEW_ONLY_PERMISSIONS)
        if getattr(assignment, "can_manage_stock", False):
            base.append("manage_refills")
        return base
    return normalize_permissions(raw, can_manage_stock=getattr(assignment, "can_manage_stock", False))


def has_permission(assignment, permission: str) -> bool:
    if not assignment or getattr(assignment, "status", None) != "active":
        return False
    return permission in effective_permissions(assignment)
