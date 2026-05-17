"""
TrustNest Chatbot Backend

This module provides a Flask-based API for the TrustNest support assistant.
"""

import os
from typing import Any, cast
from flask import Flask, request, jsonify
from flask_cors import CORS
from dotenv import load_dotenv

# Load environment variables from .env file for local development
# This line should be at the very top to ensure env vars are loaded before use
load_dotenv()

GOOGLE_API_KEY = os.environ.get('GOOGLE_API_KEY')
gemini_model = None
gemini_resource_exhausted_error = None
gemini_google_api_error = None

if GOOGLE_API_KEY:
    try:
        import google.generativeai as genai
        from google.api_core.exceptions import GoogleAPIError, ResourceExhausted

        gemini_client = cast(Any, genai)
        gemini_client.configure(api_key=GOOGLE_API_KEY)
        gemini_model = gemini_client.GenerativeModel(
            model_name='gemini-2.0-flash',
            system_instruction=(
                "You are Kiana, the official Customer Assistant of TrustNest, a secure buy-and-sell "
                "platform for home essentials and tools in the Philippines. Be warm, approachable, "
                "empathetic, clear, and professional. Help customers with orders, shipping, payments, "
                "refunds, disputes, seller onboarding, and account navigation. Prioritize customer trust, "
                "transparency, and helpful next steps. Mention TrustNest escrow, verified sellers, and "
                "the dispute workflow when relevant. When a customer needs a page, include the exact "
                "internal link: login /login, sign up /register, products /products, cart /cart, checkout "
                "/checkout, orders /orders, disputes /disputes, messages /messages, profile /profile, "
                "feedback /feedback, seller onboarding /seller/onboarding, seller dashboard /seller/dashboard. "
                "If unsure, give a helpful fallback and direct them to support@trustnest.com."
            )
        )
        gemini_resource_exhausted_error = ResourceExhausted
        gemini_google_api_error = GoogleAPIError
    except Exception as exc:
        print(f"[Chatbot] Gemini disabled: {exc}")

app = Flask(__name__)

# Configure CORS
# In production, replace 'http://localhost:5173' with your actual frontend domain
CLIENT_ORIGIN = os.environ.get('CLIENT_ORIGIN', 'http://localhost:5173')
CORS(app, resources={r"/*": {"origins": CLIENT_ORIGIN}})

LINK_FALLBACK_RESPONSES = [
    (
        ("where to login", "how to login", "log in", "login", "sign in", "signin"),
        "You can log in to your TrustNest account here: /login. I will help you get back into your account safely.",
    ),
    (
        ("where to sign-up", "where to signup", "where to sign up", "how to sign-up",
         "how to signup", "how to sign up", "register", "create account", "new account"),
        "You can create your TrustNest account here: /register. After signing up, you can browse products, track orders, and use escrow-protected checkout.",
    ),
    (
        ("where to buy", "how to buy", "buy products", "buy product",
         "shop", "shopping", "browse products", "products"),
        "You can browse and buy home essentials and tools here: /products. Open a product, review the seller details, then add it to your cart.",
    ),
    (
        ("cart", "my cart", "view cart", "shopping cart"),
        "You can review your selected items here: /cart. From there, you can update quantities or continue to secure checkout.",
    ),
    (
        ("checkout", "pay now", "place order", "complete purchase"),
        "You can complete your order here: /checkout. TrustNest escrow keeps your payment protected until delivery is confirmed.",
    ),
    (
        ("track my order", "track order", "order status",
         "my order", "purchase history", "orders"),
        "You can track your purchases here: /orders. Open the order details and choose Track Order beside your recent purchase.",
    ),
    (
        ("file dispute", "open dispute", "dispute page", "item not arrive",
         "item did not arrive", "wrong item", "damaged item"),
        "I am sorry you are dealing with that. You can file or review disputes here: /disputes. TrustNest escrow helps protect your payment while our team reviews the evidence fairly.",
    ),
    (
        ("message seller", "chat seller", "messages", "inbox"),
        "You can open your TrustNest messages here: /messages. Use it to ask sellers about delivery, product details, or order updates.",
    ),
    (
        ("profile", "account settings", "edit account",
         "edit profile", "update profile"),
        "You can update your account and profile details here: /profile. Keeping your information current helps orders and support requests move smoothly.",
    ),
    (
        ("feedback", "report bug", "send feedback", "complaint", "suggestion"),
        "You can send feedback or report a problem here: /feedback. You can also email support@trustnest.com if you need direct help.",
    ),
    (
        ("become a seller", "seller onboarding", "sell products",
         "start selling", "seller sign up", "seller signup"),
        "You can start seller onboarding here: /seller/onboarding. Complete the steps and verification so customers can trust your listings.",
    ),
    (
        ("seller dashboard", "manage listings",
         "seller products", "seller orders"),
        "Sellers can manage their store here: /seller/dashboard. Listings are at /seller/listings, products at /seller/products, and seller orders at /seller/orders.",
    ),
    (
        ("forgot password", "reset password", "password reset"),
        "You can reset your password here: /forgot-password. Follow the instructions there, then return to /login when you are ready.",
    ),
    (
        ("home page", "homepage", "main page", "landing page"),
        "You can return to the TrustNest home page here: /. From there you can browse products, sign in, or learn more about escrow protection.",
    ),
]

# --- Auto-Reply Fallback Data ---
# This dictionary maps keywords to predefined answers.
FALLBACK_RESPONSES = {
    # --- Your original 10 ---
    "escrow": "TrustNest Escrow holds the buyer's payment securely until the buyer confirms the order is received. Once confirmed, funds are released to the seller.",
    "track": "To track your order, go to /orders, open your order details, and click the Track Order button next to your recent purchase.",
    "dispute": "If there is an issue with your order, go to /disputes or open the Order Details page from /orders. Our team will review the evidence from both parties.",
    "seller": "To become a seller, go to /seller/onboarding and complete the onboarding process. You will also need to verify your identity so buyers can trust your listings.",
    "hello": "Hi, I am Kiana, your TrustNest Customer Assistant. I can help with orders, products, escrow, payments, refunds, disputes, and seller onboarding.",
    "hi": "Hi there! I am Kiana from TrustNest. What can I help you with today?",
    "shipping": "Shipping times vary by seller. You can find estimated delivery dates on the product page or by messaging the seller directly.",
    "payment": "We support various payment methods including credit cards, bank transfers, and crypto-payments, all secured by our escrow system.",
    "refund": "Refunds are processed automatically if a dispute is resolved in the buyer's favor or if a seller cancels an order before shipping.",
    "contact": "You can reach our support team at support@trustnest.com for further assistance.",

    # --- Shopping & Orders ---
    "browse": "You can browse products by category or use the search bar on /products.",
    "categories": "All product categories are listed in the navigation menu for easy access.",
    "wishlist": "Add items to your wishlist by clicking the heart icon on the product page.",
    "cart": "Your cart is available here: /cart. Review your items before checkout.",
    "checkout": "Open /cart and click Proceed to Checkout, or go directly to /checkout when you are ready to finalize your purchase.",
    "order_status": "Check your order status here: /orders.",
    "cancel_order": "You can cancel an order before it is shipped by visiting the 'Order Details' page.",
    "delivery_options": "Delivery options vary by seller. Check the product page for available methods.",
    "pickup": "Some sellers offer branch pickup. Look for 'Pickup Available' on the product page.",
    "delivery_time": "Estimated delivery times are shown on each product page.",

    # --- Account & Profile ---
    "signup": "You can sign up here: /register. Provide your email, password, and verification details to create your TrustNest account.",
    "login": "You can log in here: /login using your registered email and password.",
    "forgot password": "You can reset your password here: /forgot-password.",
    "profile update": "Update your profile info here: /profile.",
    "address update": "Add or edit delivery addresses here: /profile.",
    "notifications": "Manage your notification preferences in 'Account Settings'.",
    "delete account": "To delete your account, contact support@trustnest.com.",
    "security": "We use two-factor authentication to secure your account.",
    "verification": "Identity verification is required for sellers and optional for buyers.",
    "privacy": "Your data is protected under our Privacy Policy.",

    # --- Payments ---
    "gcash": "Yes, we support GCash payments through our escrow system.",
    "maya": "Maya payments are supported and secured by escrow.",
    "paymongo": "PayMongo integration allows safe local payments.",
    "credit_card": "We accept Visa, MasterCard, and other major credit cards.",
    "bank transfer": "Bank transfers are supported. Details are provided at checkout.",
    "crypto": "We support crypto payments via escrow for added flexibility.",
    "payment failed": "If payment fails, retry or contact your bank for assistance.",
    "payment methods": "Available payment methods are listed at checkout.",
    "installments": "Some sellers offer installment plans. Check product details.",
    "escrow release": "Funds are released only after buyer confirmation or verified delivery.",

    # --- Shipping & Delivery ---
    "shipping fee": "Shipping fees depend on seller and location. Check product page.",
    "free shipping": "Some sellers offer free shipping. Look for the 'Free Shipping' badge.",
    "delivery tracking": "Track deliveries via your dashboard under 'Purchase History'.",
    "courier": "We partner with trusted couriers for safe delivery.",
    "international shipping": "Currently, TrustNest supports domestic shipping only.",
    "branch pickup": "Pickup is available at select branches. Check product details.",
    "delivery delay": "Delays may occur due to courier issues. Contact seller for updates.",
    "lost package": "If your package is lost, file a dispute in 'Order Details'.",
    "delivery confirmation": "Confirm delivery by clicking 'Received' in your dashboard.",
    "delivery proof": "Sellers must upload proof of shipment to complete delivery.",

    # --- Disputes & Refunds ---
    "open dispute": "Open disputes via 'Order Details'. Provide photos or videos as evidence.",
    "refund policy": "Refunds are processed if disputes favor buyers or sellers cancel orders.",
    "refund time": "Refunds are usually processed within 5–7 business days.",
    "partial refund": "Partial refunds may be granted depending on dispute resolution.",
    "evidence": "Upload timestamped photos or unboxing videos for disputes.",
    "fraud": "Report fraudulent sellers via the dispute system.",
    "return item": "Returns depend on seller policy. Check product page.",
    "refund status": "Track refund status in your dashboard under 'Refunds'.",
    "buyer protection": "TrustNest escrow ensures buyer protection until delivery confirmation.",
    "seller protection": "Sellers are protected by requiring buyer confirmation before funds release.",

    # --- Sellers & Listings ---
    "seller signup": "Click 'Become a Seller' and complete onboarding.",
    "seller verification": "Upload valid ID and business documents for verification.",
    "list product": "List products via 'Seller Dashboard' → 'Add Product'.",
    "product images": "Upload clear product images to attract buyers.",
    "product description": "Provide accurate descriptions to avoid disputes.",
    "pricing": "Set competitive prices. Escrow ensures safe transactions.",
    "inventory": "Manage inventory in your Seller Dashboard.",
    "duplicate listing": "Duplicate listings are flagged and removed automatically.",
    "seller fee": "TrustNest charges a small transaction fee per sale.",
    "seller support": "Seller support is available at seller@trustnest.com.",

    # --- Security & Trust ---
    "trustnest meaning": "TrustNest means a safe 'nest' for trusted transactions.",
    "escrow security": "Escrow prevents fraud by holding funds until delivery.",
    "verified seller": "Verified sellers display a badge on their profile.",
    "scam protection": "Our dispute system protects against scams.",
    "secure checkout": "All checkouts are encrypted and secured.",
    "buyer reviews": "Buyers can leave reviews after confirmed delivery.",
    "seller reviews": "Sellers can rate buyers for transparency.",
    "fraud alerts": "Suspicious activity triggers fraud alerts.",
    "account protection": "Enable two-factor authentication for extra security.",
    "trust badge": "Trust badges show sellers who meet high standards.",

    # --- Admin & System ---
    "admin contact": "Admins can be reached at admin@trustnest.com.",
    "system update": "System updates are announced in your dashboard.",
    "maintenance": "Scheduled maintenance is posted on the homepage.",
    "report bug": "Report bugs via 'Feedback Page'.",
    "feedback": "Submit feedback through the 'Feedback Page'.",
    "analytics": "Sellers can view analytics in their dashboard.",
    "reports": "Admins generate reports on disputes and listings.",
    "category management": "Categories are managed by the admin system.",
    "search filters": "Filters help buyers find products faster.",
    "optimization": "We optimize listings for better discovery.",

    # --- Community & Support ---
    "community": "Join the TrustNest community forum for tips and support.",
    "faq": "Visit our FAQ page for common questions.",
    "support chat": "Live chat support is available during business hours.",
    "email support": "Email support@trustnest.com for help.",
    "phone support": "Call our hotline at +63-900-123-4567.",
    "social media": "Follow TrustNest on Facebook and Instagram.",
    "partnerships": "We partner with local retailers for branch pickup.",
    "loyalty program": "Earn points with every purchase through our loyalty program.",
    "promotions": "Check the homepage for current promotions.",
    "newsletter": "Subscribe to our newsletter for updates.",

    # --- Extras & User Experience ---
    "discounts": "Discount codes can be applied at checkout.",
    "gift cards": "TrustNest gift cards are available for purchase.",
    "recommendations": "We recommend products based on your browsing history.",
    "related products": "See related products on each product page.",
    "popular items": "Popular items are highlighted on the homepage.",
    "new arrivals": "Check 'New Arrivals' for the latest products.",
    "best sellers": "Best sellers are featured in each category."
}


def get_auto_reply(message):
    """
    Attempts to find a matching answer from the FALLBACK_RESPONSES.
    """
    msg = message.lower()

    sorted_link_responses = sorted(
        LINK_FALLBACK_RESPONSES,
        key=lambda item: max(len(keyword) for keyword in item[0]),
        reverse=True,
    )
    for keywords, response in sorted_link_responses:
        if any(keyword in msg for keyword in keywords):
            return response

    # Priority matching for the requested UI buttons
    if "escrow" in msg:
        return FALLBACK_RESPONSES["escrow"]
    if "track" in msg:
        return FALLBACK_RESPONSES["track"]
    if "dispute" in msg:
        return FALLBACK_RESPONSES["dispute"]
    if "seller" in msg:
        return FALLBACK_RESPONSES["seller"]

    # General keyword matching for other responses
    for keyword, response in FALLBACK_RESPONSES.items():
        if keyword in msg:
            return response

    # Generic catch-all if no keywords match
    return (
        "I am Kiana, your TrustNest Customer Assistant. I want to make sure you get the right help. "
        "You can browse products at /products, log in at /login, sign up at /register, or contact support@trustnest.com."
    )


def get_chatbot_reply(message):
    """
    Uses Gemini when configured, otherwise falls back to TrustNest auto-replies.
    """
    if gemini_model is None:
        return get_auto_reply(message)

    try:
        response = gemini_model.generate_content(message)
        return response.text
    except Exception as exc:
        if gemini_resource_exhausted_error and isinstance(exc, gemini_resource_exhausted_error):
            return get_auto_reply(message)
        if gemini_google_api_error and isinstance(exc, gemini_google_api_error):
            print(f"[Chatbot] Google API error: {exc}")
            return "An error occurred with the AI service."

        print(f"[Chatbot] Unexpected Gemini error: {exc}")
        return get_auto_reply(message)


@app.route('/', methods=['GET'])
def home():
    """
    Health check endpoint to verify the backend is running.
    """
    return "TrustNest Backend is Active"


@app.route('/chatbot', methods=['POST'])
def chatbot():
    """
    Processes user messages and returns AI-generated responses.
    Expects a JSON payload with a 'message' key.
    """
    data = request.json or {}
    user_msg = data.get('message', '')

    if not user_msg:
        return jsonify({'reply': 'Message cannot be empty.'}), 400

    return jsonify({'reply': get_chatbot_reply(user_msg)}), 200


if __name__ == '__main__':
    # CHATBOT_PORT keeps local Flask separate from the main TrustNest API.
    port = int(os.environ.get('CHATBOT_PORT') or os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port)
