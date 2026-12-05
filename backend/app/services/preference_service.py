from sqlalchemy.orm import Session

from app.models.enhancements import PatientPreference


def get_or_create_patient_preferences(db: Session, patient_id: str) -> PatientPreference:
    pref = db.get(PatientPreference, patient_id)
    if not pref:
        pref = PatientPreference(patient_id=patient_id)
        db.add(pref)
        db.flush()
    return pref
