from .navigation import navigate_to_page, open_marketplace_search, open_dashboard, fill_field, open_modal
from .marketplace import (
    search_marketplace, search_products, search_buyers, search_fpos,
    create_listing, create_produce_listing, update_listing, delete_listing,
)
from .pricing import get_market_prices, get_current_price, predict_price, get_fair_price_prediction
from .demand import get_demand_forecast
from .orders import get_orders, get_order_status, create_order, cancel_order
from .payments import get_payment_status
from .quality import analyze_quality
from .traceability import get_traceability
from .schemes import search_schemes

try:
    from pipecat.tools import FunctionTool

    TOOLS = [
        FunctionTool(navigate_to_page),
        FunctionTool(open_marketplace_search),
        FunctionTool(open_dashboard),
        FunctionTool(fill_field),
        FunctionTool(open_modal),
        FunctionTool(search_products),
        FunctionTool(search_marketplace),
        FunctionTool(search_buyers),
        FunctionTool(search_fpos),
        FunctionTool(create_listing),
        FunctionTool(create_produce_listing),
        FunctionTool(update_listing),
        FunctionTool(delete_listing),
        FunctionTool(get_market_prices),
        FunctionTool(get_current_price),
        FunctionTool(get_demand_forecast),
        FunctionTool(get_orders),
        FunctionTool(get_order_status),
        FunctionTool(create_order),
        FunctionTool(cancel_order),
        FunctionTool(predict_price),
        FunctionTool(get_fair_price_prediction),
        FunctionTool(get_payment_status),
        FunctionTool(analyze_quality),
        FunctionTool(get_traceability),
        FunctionTool(search_schemes),
    ]
except ImportError:
    TOOLS = []
