from .db import Base, engine
from . import models  # noqa: F401 - registers tables

Base.metadata.create_all(bind=engine)
print("KisanNexus database tables created")
