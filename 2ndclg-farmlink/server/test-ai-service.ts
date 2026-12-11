import dotenv from 'dotenv';
dotenv.config();

import * as aiService from './src/services/ai.service.js';

async function testAIService() {
  console.log('🧪 Testing AI Service with aihubmix.com (ox-alpha model)\n');

  try {
    // Test 1: Simple chat completion
    console.log('Test 1: Simple Chat Completion');
    console.log('================================');
    const response1 = await aiService.generateChatCompletion({
      messages: [
        { role: 'user', content: 'Hello, how are you?' }
      ],
    });
    console.log('Response:', response1);
    console.log('\n');

    // Test 2: Assistant response for farmer
    console.log('Test 2: Assistant Response (Farmer)');
    console.log('====================================');
    const response2 = await aiService.generateAssistantResponse(
      'What is the current market price for tomatoes?',
      'FARMER',
      { farms: 2, totalAcreage: 5, produceListings: 3 }
    );
    console.log('Response:', response2);
    console.log('\n');

    // Test 3: Crop quality analysis
    console.log('Test 3: Crop Quality Analysis');
    console.log('==============================');
    const response3 = await aiService.analyzeCropQuality({
      cropName: 'Tomato',
      description: 'Fresh red tomatoes, uniform size, no visible defects',
    });
    console.log('Response:', JSON.stringify(response3, null, 2));
    console.log('\n');

    // Test 4: Demand forecast
    console.log('Test 4: Demand Forecast');
    console.log('=======================');
    const response4 = await aiService.generateDemandForecast({
      cropName: 'Wheat',
      region: 'Maharashtra',
    });
    console.log('Response:', JSON.stringify(response4, null, 2));
    console.log('\n');

    // Test 5: Price prediction
    console.log('Test 5: Price Prediction');
    console.log('========================');
    const response5 = await aiService.generatePricePrediction({
      cropName: 'Onion',
      region: 'Nashik',
      quality: 'A',
      currentMarketPrice: 2500,
    });
    console.log('Response:', JSON.stringify(response5, null, 2));
    console.log('\n');

    console.log('✅ All tests completed successfully!');
  } catch (error) {
    console.error('❌ Test failed:', error);
    if (error instanceof Error) {
      console.error('Error message:', error.message);
      console.error('Stack:', error.stack);
    }
  }
}

testAIService();
