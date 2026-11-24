"""Alembic environment for the isolated importer database."""
from alembic import context

from scripts.catalog_models import CatalogBase


def run_migrations():
    # The importer supplies a connection to its dedicated catalog database.
    connection = context.config.attributes["connection"]
    context.configure(
        connection=connection,
        target_metadata=CatalogBase.metadata,
        version_table="catalog_alembic_version",
        version_table_schema=connection.get_execution_options()
        .get("schema_translate_map", {}).get(None),
    )
    with context.begin_transaction():
        context.run_migrations()


run_migrations()
