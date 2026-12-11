from sqlalchemy import create_engine, text
from sqlalchemy.orm import Session
from app.models import Listing, Order

engine = create_engine('sqlite:///./admin_console_test.db')
with Session(engine) as db:
    listings = db.scalars(select(Listing)).all()
    for l in listings:
        print('listing:', l.id, 'crop:', l.crop, 'status:', l.status)
    orders = db.scalars(select(Order)).all()
    for o in orders:
        print('order:', o.id, 'status:', o.status, 'listing_id:', o.listing_id)
