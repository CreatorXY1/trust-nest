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
        return jsonify({'reply': "Quota reached. Please try again in 60 seconds."}), 429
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
