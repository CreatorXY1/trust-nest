require('dotenv').config();
const fetch = globalThis.fetch; // in case node doesn't have fetch, but node v18+ does

// Let's run a query to get the chatbot or system config to find out the exchange rate, or query the system endpoint
const baseUrl = process.env.CLIENT_ORIGIN || 'https://trust-nest.onrender.com';

(async () => {
    try {
        const res = await fetch(`${baseUrl}/api/health`);
        console.log("Health Check:", res.status);
        
        // Wait, let's call the public endpoint or check server.cjs implementation of currency rates.
        // Let's look at the database. In our last query, we saw:
        // Redmajic 11 Air: price = 565.19, seller_price = 33866.99
        // 33866.99 / 565.19 = 59.921
        // original_price = 834.42, seller_original_price = 50000.00
        // 50000.00 / 834.42 = 59.921
        // So the rate is exactly 59.92138!
        // Let's print this calculated rate.
        const rate = 33866.99 / 565.19;
        console.log("Calculated PHP rate from existing product:", rate);
    } catch (e) {
        console.error("Error:", e.message);
    }
})();
