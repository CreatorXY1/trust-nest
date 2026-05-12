"""
TrustNest Chatbot Backend

This module provides a Flask-based API for the TrustNest AI assistant,
integrating with Google's Gemini generative AI models.
"""

import os
from flask import Flask, request, jsonify
from flask_cors import CORS
import google.generativeai as genai
from google.api_core.exceptions import ResourceExhausted, GoogleAPIError
from dotenv import load_dotenv  # Added for local development
import importlib

# Load environment variables from .env file for local development
# This line should be at the very top to ensure env vars are loaded before use
load_dotenv()

# --- Environment Setup ---
# Prioritize environment variables (Render/Local .env)
API_KEY = os.environ.get('GOOGLE_API_KEY')

if not API_KEY:
    # Fallback: Attempt to load from google.colab.userdata dynamically
    try:
        colab_userdata = importlib.import_module("google.colab.userdata")
        API_KEY = colab_userdata.get('GOOGLE_API_KEY')
    except (ImportError, ModuleNotFoundError):
        pass

if not API_KEY:
    raise ValueError(
        "GOOGLE_API_KEY environment variable is not set. Chatbot cannot function.")

# Configure Google Generative AI with System Instructions
genai.configure(api_key=API_KEY)
model = genai.GenerativeModel(
    model_name='gemini-2.0-flash',
    system_instruction="You are the TrustNest AI assistant. Respond naturally and helpfully."
)

app = Flask(__name__)

# Configure CORS
# In production, replace 'http://localhost:5173' with your actual frontend domain
CLIENT_ORIGIN = os.environ.get('CLIENT_ORIGIN', 'http://localhost:5173')
CORS(app, resources={r"/*": {"origins": CLIENT_ORIGIN}})

# --- Auto-Reply Fallback Data ---
# This dictionary maps keywords to predefined answers.
FALLBACK_RESPONSES = {
    # --- Your original 10 ---
    "escrow": "TrustNest Escrow holds the buyer's payment securely until the buyer confirms the order is received. Once confirmed, funds are released to the seller.",
    "track": "To track your order, go to your 'Purchase History' in your dashboard and click on the 'Track Order' button next to your recent purchase.",
    "dispute": "If there is an issue with your order, you can file a dispute through the 'Order Details' page. Our team will review the evidence from both parties.",
    "seller": "To become a seller, click on 'Become a Seller' in the navigation bar. You will need to complete the onboarding process and verify your identity.",
    "hello": "Hello! I am the TrustNest Auto-Responder. How can I help you today?",
    "hi": "Hi there! Welcome to TrustNest. What can I assist you with?",
    "shipping": "Shipping times vary by seller. You can find estimated delivery dates on the product page or by messaging the seller directly.",
    "payment": "We support various payment methods including credit cards, bank transfers, and crypto-payments, all secured by our escrow system.",
    "refund": "Refunds are processed automatically if a dispute is resolved in the buyer's favor or if a seller cancels an order before shipping.",
    "contact": "You can reach our support team at support@trustnest.com for further assistance.",

    # --- Shopping & Orders ---
    "browse": "You can browse products by category or use the search bar at the top of the page.",
    "categories": "All product categories are listed in the navigation menu for easy access.",
    "wishlist": "Add items to your wishlist by clicking the heart icon on the product page.",
    "cart": "Your cart is accessible at the top right corner. Review items before checkout.",
    "checkout": "Click 'Proceed to Checkout' in your cart to finalize your purchase.",
    "order_status": "Check your order status in 'Purchase History' under your dashboard.",
    "cancel_order": "You can cancel an order before it is shipped by visiting the 'Order Details' page.",
    "delivery_options": "Delivery options vary by seller. Check the product page for available methods.",
    "pickup": "Some sellers offer branch pickup. Look for 'Pickup Available' on the product page.",
    "delivery_time": "Estimated delivery times are shown on each product page.",

    # --- Account & Profile ---
    "signup": "Click 'Sign Up' and provide your email, password, and verification details.",
    "login": "Log in using your registered email and password.",
    "forgot_password": "Click 'Forgot Password' on the login page to reset your password.",
    "profile_update": "Update your profile info under 'Account Settings'.",
    "address_update": "Add or edit delivery addresses in your profile settings.",
    "notifications": "Manage your notification preferences in 'Account Settings'.",
    "delete_account": "To delete your account, contact support@trustnest.com.",
    "security": "We use two-factor authentication to secure your account.",
    "verification": "Identity verification is required for sellers and optional for buyers.",
    "privacy": "Your data is protected under our Privacy Policy.",

    # --- Payments ---
    "gcash": "Yes, we support GCash payments through our escrow system.",
    "maya": "Maya payments are supported and secured by escrow.",
    "paymongo": "PayMongo integration allows safe local payments.",
    "credit_card": "We accept Visa, MasterCard, and other major credit cards.",
    "bank_transfer": "Bank transfers are supported. Details are provided at checkout.",
    "crypto": "We support crypto payments via escrow for added flexibility.",
    "payment_failed": "If payment fails, retry or contact your bank for assistance.",
    "payment_methods": "Available payment methods are listed at checkout.",
    "installments": "Some sellers offer installment plans. Check product details.",
    "escrow_release": "Funds are released only after buyer confirmation or verified delivery.",

    # --- Shipping & Delivery ---
    "shipping_fee": "Shipping fees depend on seller and location. Check product page.",
    "free_shipping": "Some sellers offer free shipping. Look for the 'Free Shipping' badge.",
    "delivery_tracking": "Track deliveries via your dashboard under 'Purchase History'.",
    "courier": "We partner with trusted couriers for safe delivery.",
    "international_shipping": "Currently, TrustNest supports domestic shipping only.",
    "branch_pickup": "Pickup is available at select branches. Check product details.",
    "delivery_delay": "Delays may occur due to courier issues. Contact seller for updates.",
    "lost_package": "If your package is lost, file a dispute in 'Order Details'.",
    "delivery_confirmation": "Confirm delivery by clicking 'Received' in your dashboard.",
    "delivery_proof": "Sellers must upload proof of shipment to complete delivery.",

    # --- Disputes & Refunds ---
    "open_dispute": "Open disputes via 'Order Details'. Provide photos or videos as evidence.",
    "refund_policy": "Refunds are processed if disputes favor buyers or sellers cancel orders.",
    "refund_time": "Refunds are usually processed within 5–7 business days.",
    "partial_refund": "Partial refunds may be granted depending on dispute resolution.",
    "evidence": "Upload timestamped photos or unboxing videos for disputes.",
    "fraud": "Report fraudulent sellers via the dispute system.",
    "return_item": "Returns depend on seller policy. Check product page.",
    "refund_status": "Track refund status in your dashboard under 'Refunds'.",
    "buyer_protection": "TrustNest escrow ensures buyer protection until delivery confirmation.",
    "seller_protection": "Sellers are protected by requiring buyer confirmation before funds release.",

    # --- Sellers & Listings ---
    "seller_signup": "Click 'Become a Seller' and complete onboarding.",
    "seller_verification": "Upload valid ID and business documents for verification.",
    "list_product": "List products via 'Seller Dashboard' → 'Add Product'.",
    "product_images": "Upload clear product images to attract buyers.",
    "product_description": "Provide accurate descriptions to avoid disputes.",
    "pricing": "Set competitive prices. Escrow ensures safe transactions.",
    "inventory": "Manage inventory in your Seller Dashboard.",
    "duplicate_listing": "Duplicate listings are flagged and removed automatically.",
    "seller_fee": "TrustNest charges a small transaction fee per sale.",
    "seller_support": "Seller support is available at seller@trustnest.com.",

    # --- Security & Trust ---
    "trustnest_meaning": "TrustNest means a safe 'nest' for trusted transactions.",
    "escrow_security": "Escrow prevents fraud by holding funds until delivery.",
    "verified_seller": "Verified sellers display a badge on their profile.",
    "scam_protection": "Our dispute system protects against scams.",
    "secure_checkout": "All checkouts are encrypted and secured.",
    "buyer_reviews": "Buyers can leave reviews after confirmed delivery.",
    "seller_reviews": "Sellers can rate buyers for transparency.",
    "fraud_alerts": "Suspicious activity triggers fraud alerts.",
    "account_protection": "Enable two-factor authentication for extra security.",
    "trust_badge": "Trust badges show sellers who meet high standards.",

    # --- Admin & System ---
    "admin_contact": "Admins can be reached at admin@trustnest.com.",
    "system_update": "System updates are announced in your dashboard.",
    "maintenance": "Scheduled maintenance is posted on the homepage.",
    "report_bug": "Report bugs via 'Feedback Page'.",
    "feedback": "Submit feedback through the 'Feedback Page'.",
    "analytics": "Sellers can view analytics in their dashboard.",
    "reports": "Admins generate reports on disputes and listings.",
    "category_management": "Categories are managed by the admin system.",
    "search_filters": "Filters help buyers find products faster.",
    "optimization": "We optimize listings for better discovery.",

    # --- Community & Support ---
    "community": "Join the TrustNest community forum for tips and support.",
    "faq": "Visit our FAQ page for common questions.",
    "support_chat": "Live chat support is available during business hours.",
    "email_support": "Email support@trustnest.com for help.",
    "phone_support": "Call our hotline at +63-900-123-4567.",
    "social_media": "Follow TrustNest on Facebook and Instagram.",
    "partnerships": "We partner with local retailers for branch pickup.",
    "loyalty_program": "Earn points with every purchase through our loyalty program.",
    "promotions": "Check the homepage for current promotions.",
    "newsletter": "Subscribe to our newsletter for updates.",

    # --- Extras & User Experience ---
    "discounts": "Discount codes can be applied at checkout.",
    "gift_cards": "TrustNest gift cards are available for purchase.",
    "recommendations": "We recommend products based on your browsing history.",
    "related_products": "See related products on each product page.",
    "popular_items": "Popular items are highlighted on the homepage.",
    "new_arrivals": "Check 'New Arrivals' for the latest products.",
    "best_sellers": "Best sellers are featured in each category."
}


def get_auto_reply(message):
    """
    Attempts to find a matching answer from the FALLBACK_RESPONSES.
    """
    msg = message.lower()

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
    return "The TrustNest AI is currently under high load. For general questions, please check our FAQ or contact support@trustnest.com."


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

    try:
        response = model.generate_content(user_msg)
        return jsonify({'reply': response.text})
    except ResourceExhausted:
        # Fallback to Auto-Reply when Gemini quota is reached
        return jsonify({'reply': get_auto_reply(user_msg)}), 200
    except GoogleAPIError as e:
        # Catch other specific Google API errors
        print(f"Google API Error: {e}")
        return jsonify({'reply': "An error occurred with the AI service."}), 500
    except RuntimeError as e:
        # General error fallback for unexpected issues
        print(f"Unexpected error: {e}")
        return jsonify({'reply': "Internal Server Error"}), 500


if __name__ == '__main__':
    # Use port assigned by the hosting service
    port = int(os.environ.get('PORT', 5000))
    app.run(host='0.0.0.0', port=port)
