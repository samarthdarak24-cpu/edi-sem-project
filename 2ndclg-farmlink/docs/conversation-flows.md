# Farmilink Saathi Conversation Flows

## Flow 1: Marketplace navigation

User: "Marketplace kholo."
Agent: navigateToPage("marketplace")

## Flow 2: Create listing

User: "Mere paas 500 kilo tomato hai."
Agent: "Bilkul. Tomato kis location se hai?"
User: "Nashik."
Agent: "Ye kab available hoga?"
User: "Next Monday."
Agent: "Quality ya grade pata hai?"
User: "Grade A."
Agent: "Aapke 500 kilo Grade A tomato Nashik se hain aur next Monday available honge. Kya main listing create karun?"
User: "Haan."
Agent: createProduceListing(...) -> "Listing successfully create ho gayi."

## Flow 3: Price check

User: "Aaj tomato ka bhav kya hai?"
Agent: getCurrentMarketPrice("tomato") -> "Nashik mein tomato ka current market price ₹X per quintal hai."

## Flow 4: Demand forecast

User: "मला कांद्याची मागणी कशी आहे ते सांगा."
Agent: getDemandForecast("onion") -> Marathi response with forecast.

## Flow 5: Order status

User: "Mera order kaha tak pahucha?"
Agent: getOrderStatus(orderId) -> "Order XYZ shipped hai, in transit mein hai."

## Flow 6: Order cancellation

User: "Order cancel karna hai."
Agent: checkOrder() -> "Ye order cancel karne ke liye confirm karein. Kya main cancellation request submit karun?"
User: "Haan."
Agent: cancelOrder(orderId) -> "Order cancel ho gaya."

## Flow 7: Password refusal

User: "Password bata deta hoon."
Agent: "For security, please enter your password or OTP directly on the screen."

## Flow 8: Interruption

Assistant: "Farmilink marketplace mein..."
User: "Stop. Mujhe onion chahiye."
Agent: Immediately stops TTS and processes new request.

## Flow 9: Marathi selling

User: "माझ्याकडे पाचशे किलो कांदा आहे."
Agent: understands Marathi, extracts crop=onion, quantity=500kg, asks location.

## Flow 10: Hinglish buyer search

User: "Mere paas 500 kilo tomato hai, buyer dhundho."
Agent: understands Hinglish, searches matching buyers, returns relevant results.
