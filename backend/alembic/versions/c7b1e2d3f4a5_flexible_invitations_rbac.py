"""flexible_invitations_rbac

Revision ID: c7b1e2d3f4a5
Revises: b31075fb27a8
Create Date: 2026-12-09 17:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy import Text
from sqlalchemy.dialects import postgresql

revision: str = "c7b1e2d3f4a5"
down_revision: Union[str, Sequence[str], None] = "b31075fb27a8"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

JSONCol = sa.JSON().with_variant(postgresql.JSONB(astext_type=Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "caregiver_invitations",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("direction", sa.String(length=30), nullable=False),
        sa.Column("inviter_user_id", sa.String(length=36), nullable=False),
        sa.Column("invitee_user_id", sa.String(length=36), nullable=True),
        sa.Column("invitee_name", sa.String(length=120), nullable=True),
        sa.Column("invitee_email", sa.String(length=255), nullable=True),
        sa.Column("invitee_phone", sa.String(length=40), nullable=True),
        sa.Column("invitation_token_hash", sa.String(length=128), nullable=False),
        sa.Column("patient_id", sa.String(length=36), nullable=True),
        sa.Column("caregiver_id", sa.String(length=36), nullable=True),
        sa.Column("relationship", sa.String(length=80), nullable=True),
        sa.Column("requested_permissions", JSONCol, nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("invitation_status", sa.String(length=20), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("accepted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "direction IN ('patient_to_caregiver', 'caregiver_to_patient')",
            name="ck_cg_invite_direction",
        ),
        sa.CheckConstraint(
            "invitation_status IN ('pending', 'accepted', 'rejected', 'expired', 'cancelled', 'revoked')",
            name="ck_cg_invite_status",
        ),
        sa.ForeignKeyConstraint(["inviter_user_id"], ["profiles.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["invitee_user_id"], ["profiles.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["patient_id"], ["profiles.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["caregiver_id"], ["profiles.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("invitation_token_hash"),
    )
    with op.batch_alter_table("caregiver_invitations", schema=None) as batch_op:
        batch_op.create_index("ix_cg_invitations_inviter", ["inviter_user_id"], unique=False)
        batch_op.create_index("ix_cg_invitations_email", ["invitee_email"], unique=False)
        batch_op.create_index("ix_cg_invitations_phone", ["invitee_phone"], unique=False)
        batch_op.create_index("ix_cg_invitations_status", ["invitation_status"], unique=False)
        batch_op.create_index("ix_cg_invitations_patient", ["patient_id"], unique=False)
        batch_op.create_index("ix_cg_invitations_caregiver", ["caregiver_id"], unique=False)

    with op.batch_alter_table("caregiver_assignments", schema=None) as batch_op:
        batch_op.add_column(sa.Column("permissions", JSONCol, nullable=True))
        batch_op.add_column(sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True))

    with op.batch_alter_table("patient_preferences", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "management_preference",
                sa.String(length=30),
                nullable=False,
                server_default="independent",
            )
        )
        batch_op.create_check_constraint(
            "ck_patient_pref_mgmt",
            "management_preference IN ('independent', 'caregiver_assisted', 'both')",
        )

    with op.batch_alter_table("prescriptions", schema=None) as batch_op:
        batch_op.add_column(sa.Column("uploaded_by", sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column("verified_by", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_prescriptions_uploaded_by", "profiles", ["uploaded_by"], ["id"], ondelete="SET NULL"
        )
        batch_op.create_foreign_key(
            "fk_prescriptions_verified_by", "profiles", ["verified_by"], ["id"], ondelete="SET NULL"
        )

    with op.batch_alter_table("medications", schema=None) as batch_op:
        batch_op.add_column(sa.Column("created_by", sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column("verified_by", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_medications_created_by", "profiles", ["created_by"], ["id"], ondelete="SET NULL"
        )
        batch_op.create_foreign_key(
            "fk_medications_verified_by", "profiles", ["verified_by"], ["id"], ondelete="SET NULL"
        )

    with op.batch_alter_table("medication_schedules", schema=None) as batch_op:
        batch_op.add_column(sa.Column("created_by", sa.String(length=36), nullable=True))
        batch_op.create_foreign_key(
            "fk_med_schedules_created_by", "profiles", ["created_by"], ["id"], ondelete="SET NULL"
        )

    with op.batch_alter_table("dose_logs", schema=None) as batch_op:
        batch_op.drop_constraint("ck_dose_logs_source", type_="check")
        batch_op.create_check_constraint("ck_dose_logs_source", "source IN ('patient', 'caregiver', 'system')")

    with op.batch_alter_table("audit_logs", schema=None) as batch_op:
        batch_op.add_column(sa.Column("patient_id", sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column("source", sa.String(length=30), nullable=True))
        batch_op.add_column(sa.Column("previous_values", JSONCol, nullable=True))
        batch_op.add_column(sa.Column("updated_values", JSONCol, nullable=True))
        batch_op.create_foreign_key(
            "fk_audit_logs_patient", "profiles", ["patient_id"], ["id"], ondelete="CASCADE"
        )
        batch_op.create_index("ix_audit_logs_patient_created", ["patient_id", "created_at"], unique=False)


def downgrade() -> None:
    with op.batch_alter_table("audit_logs", schema=None) as batch_op:
        batch_op.drop_index("ix_audit_logs_patient_created")
        batch_op.drop_constraint("fk_audit_logs_patient", type_="foreignkey")
        batch_op.drop_column("updated_values")
        batch_op.drop_column("previous_values")
        batch_op.drop_column("source")
        batch_op.drop_column("patient_id")

    with op.batch_alter_table("dose_logs", schema=None) as batch_op:
        batch_op.drop_constraint("ck_dose_logs_source", type_="check")
        batch_op.create_check_constraint("ck_dose_logs_source", "source IN ('patient', 'system')")

    with op.batch_alter_table("medication_schedules", schema=None) as batch_op:
        batch_op.drop_constraint("fk_med_schedules_created_by", type_="foreignkey")
        batch_op.drop_column("created_by")

    with op.batch_alter_table("medications", schema=None) as batch_op:
        batch_op.drop_constraint("fk_medications_verified_by", type_="foreignkey")
        batch_op.drop_constraint("fk_medications_created_by", type_="foreignkey")
        batch_op.drop_column("verified_by")
        batch_op.drop_column("created_by")

    with op.batch_alter_table("prescriptions", schema=None) as batch_op:
        batch_op.drop_constraint("fk_prescriptions_verified_by", type_="foreignkey")
        batch_op.drop_constraint("fk_prescriptions_uploaded_by", type_="foreignkey")
        batch_op.drop_column("verified_by")
        batch_op.drop_column("uploaded_by")

    with op.batch_alter_table("patient_preferences", schema=None) as batch_op:
        batch_op.drop_constraint("ck_patient_pref_mgmt", type_="check")
        batch_op.drop_column("management_preference")

    with op.batch_alter_table("caregiver_assignments", schema=None) as batch_op:
        batch_op.drop_column("revoked_at")
        batch_op.drop_column("permissions")

    with op.batch_alter_table("caregiver_invitations", schema=None) as batch_op:
        batch_op.drop_index("ix_cg_invitations_caregiver")
        batch_op.drop_index("ix_cg_invitations_patient")
        batch_op.drop_index("ix_cg_invitations_status")
        batch_op.drop_index("ix_cg_invitations_phone")
        batch_op.drop_index("ix_cg_invitations_email")
        batch_op.drop_index("ix_cg_invitations_inviter")

    op.drop_table("caregiver_invitations")
