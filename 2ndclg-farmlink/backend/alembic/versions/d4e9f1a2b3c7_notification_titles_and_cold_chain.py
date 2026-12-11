"""notification title/body and cold chain readings

Revision ID: d4e9f1a2b3c7
Revises: 9d1e2b3a4c5d
Create Date: 2026-11-29 00:00:00.000000
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'd4e9f1a2b3c7'
down_revision: Union[str, None] = '9d1e2b3a4c5d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('notifications') as batch_op:
        batch_op.add_column(sa.Column('title', sa.String(), nullable=False, server_default=''))
        batch_op.alter_column('message', new_column_name='body')
    op.create_table(
        'cold_chain_readings',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('order_id', sa.String(), nullable=False),
        sa.Column('temp_c', sa.Float(), nullable=False),
        sa.Column('at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['order_id'], ['orders.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_cold_chain_readings_order_id'), 'cold_chain_readings', ['order_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_cold_chain_readings_order_id'), table_name='cold_chain_readings')
    op.drop_table('cold_chain_readings')
    with op.batch_alter_table('notifications') as batch_op:
        batch_op.alter_column('body', new_column_name='message')
        batch_op.drop_column('title')
