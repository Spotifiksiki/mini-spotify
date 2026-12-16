"""Prevent mutation of published embedding identities and vectors."""

from alembic import op


revision = "71e8a4c620d9"
down_revision = "6a2f9e84b7c1"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE FUNCTION protect_embedding_release() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF (NEW.version, NEW.model_id, NEW.model_revision,
              NEW.preprocessing_version, NEW.embedding_dimension, NEW.created_at)
             IS DISTINCT FROM
             (OLD.version, OLD.model_id, OLD.model_revision,
              OLD.preprocessing_version, OLD.embedding_dimension, OLD.created_at)
          THEN
            RAISE EXCEPTION 'Embedding release identity is immutable';
          END IF;
          RETURN NEW;
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER protect_embedding_release_update
        BEFORE UPDATE ON embedding_releases
        FOR EACH ROW EXECUTE FUNCTION protect_embedding_release()
    """)
    op.execute("""
        CREATE FUNCTION protect_track_embedding() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          RAISE EXCEPTION 'Track embedding is immutable';
        END;
        $$
    """)
    op.execute("""
        CREATE TRIGGER protect_track_embedding_update
        BEFORE UPDATE ON track_embeddings
        FOR EACH ROW EXECUTE FUNCTION protect_track_embedding()
    """)


def downgrade() -> None:
    op.execute("DROP TRIGGER protect_track_embedding_update ON track_embeddings")
    op.execute("DROP FUNCTION protect_track_embedding()")
    op.execute("DROP TRIGGER protect_embedding_release_update ON embedding_releases")
    op.execute("DROP FUNCTION protect_embedding_release()")
