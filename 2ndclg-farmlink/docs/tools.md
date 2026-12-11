# Farmilink Saathi Tools

## Navigation tools
- `navigateToPage(page)` - Safe page navigation
- `openMarketplaceSearch(query)` - Open marketplace with query
- `openDashboard()` - Open user dashboard
- `fillField(fieldId, value)` - Fill safe predefined fields
- `openModal(modalId)` - Open safe modals

## Marketplace tools
- `searchMarketplace(crop, location, minQuantity, maxPrice, quality)` - Search listings
- `createProduceListing(crop, quantity, unit, location, availabilityDate, quality, expectedPrice)` - Create listing (requires confirmation)

## Pricing tools
- `getCurrentPrice(crop, location)` - Live mandi price
- `predictPrice(crop, location, quality)` - Fair price prediction

## Demand tools
- `getDemandForecast(crop, location, period)` - Demand forecast

## Order tools
- `getOrderStatus(orderId)` - Order status
- `cancelOrder(orderId, confirm)` - Cancel order (requires confirmation)

## Quality tools
- `analyzeQuality(produceId, imageUrl)` - Quality assessment

## Traceability tools
- `getTraceability(batchId, produceId)` - Traceability record

## Scheme tools
- `searchSchemes(crop, state, farmerType)` - Government schemes

## UI action contract

All tools return:
```json
{
  "success": true,
  "message": "...",
  "ui_action": { "type": "navigate", "target": "..." }
}
```

Frontend executes `ui_action` only if type is in the safe allowlist.
