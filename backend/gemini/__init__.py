"""
Voltrix Gemini explanation layer.
"""

from .client import GeminiCopilot
from .fallback import generate_fallback_explanation

__all__ = ["GeminiCopilot", "generate_fallback_explanation"]
