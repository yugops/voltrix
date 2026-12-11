"""
Gemini Copilot Client.
Communicates with Google GenAI / Generative Language API with automatic fallback.
"""

from __future__ import annotations
import os
from typing import Optional, Tuple
from dotenv import load_dotenv
from backend.schemas.optimization import OptimizationResult
from backend.schemas.plant import PlantState
from backend.schemas.forecast import ForecastResult
from .fallback import generate_fallback_explanation
from .prompts import build_explanation_prompt, SYSTEM_PROMPT

load_dotenv()


class GeminiCopilot:
    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or os.getenv("GEMINI_API_KEY")
        self._explanation_cache: Dict[str, Tuple[str, bool]] = {}
        if self.api_key:
            try:
                import google.generativeai as genai
                genai.configure(api_key=self.api_key)
                model_name = os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")
                self._model = genai.GenerativeModel(model_name)
            except Exception as e:
                print(f"[GeminiClient] Initialization warning: {e}")
                self._model = None

    def explain_recommendation(
        self,
        plant_state: PlantState,
        forecast: ForecastResult,
        optimization_result: OptimizationResult,
        cache_key: Optional[str] = None,
        machine_breakdown: Optional[List[Dict[str, Any]]] = None,
        generator_info: Optional[Dict[str, Any]] = None,
    ) -> Tuple[str, bool]:
        """
        Generates explanation for the operator with caching per Section 18.
        Returns: (explanation_text, is_fallback)
        """
        # 1. Check explanation cache
        if cache_key and cache_key in self._explanation_cache:
            return self._explanation_cache[cache_key]

        if not self._model:
            fallback_text = generate_fallback_explanation(
                optimization_result, plant_state, machine_breakdown=machine_breakdown, generator_info=generator_info
            )
            if cache_key:
                self._explanation_cache[cache_key] = (fallback_text, True)
            return fallback_text, True

        prompt = build_explanation_prompt(
            plant_state, forecast, optimization_result, machine_breakdown=machine_breakdown, generator_info=generator_info
        )
        try:
            response = self._model.generate_content(
                prompt,
                generation_config={"temperature": 0.2, "max_output_tokens": 4096},
                request_options={"timeout": 6.0},
            )
            if response and response.text:
                res = (response.text.strip(), False)
                if cache_key:
                    self._explanation_cache[cache_key] = res
                return res
            fallback_text = generate_fallback_explanation(
                optimization_result, plant_state, machine_breakdown=machine_breakdown, generator_info=generator_info
            )
            if cache_key:
                self._explanation_cache[cache_key] = (fallback_text, True)
            return fallback_text, True
        except Exception as exc:
            print(f"[GeminiClient] LLM error or timeout: {exc}. Using deterministic fallback.")
            fallback_text = generate_fallback_explanation(
                optimization_result, plant_state, machine_breakdown=machine_breakdown, generator_info=generator_info
            )
            if cache_key:
                self._explanation_cache[cache_key] = (fallback_text, True)
            return fallback_text, True

    def answer_operator_query(
        self,
        query: str,
        plant_state: PlantState,
        optimization_result: OptimizationResult,
    ) -> str:
        """
        Answers operator Q&A strictly contextualized on the current plant and optimization state.
        """
        if not self._model:
            return (
                f"[Fallback Response] Current recommendation: {optimization_result.allocation}. "
                f"Financial cost: ${optimization_result.financial_cost_per_hour:,.2f}/h. "
                f"Carbon penalty: ${optimization_result.carbon_cost_per_hour:,.2f}/h (beta={optimization_result.beta}). "
                f"Deficit: {optimization_result.deficit_mw:.1f} MW. Query '{query}' recorded."
            )

        context_prompt = (
            f"{SYSTEM_PROMPT}\n\n"
            f"CURRENT CONTEXT:\n"
            f"Demand: {plant_state.demand_mw} MW, Generation: {plant_state.renewable_generation_mw} MW\n"
            f"Deficit: {optimization_result.deficit_mw} MW\n"
            f"Chosen Allocation: {optimization_result.allocation.model_dump()}\n"
            f"Financial Cost: ${optimization_result.financial_cost_per_hour}/h\n"
            f"Carbon Cost: ${optimization_result.carbon_cost_per_hour}/h\n\n"
            f"OPERATOR QUESTION: {query}\n\n"
            f"Answer the operator directly, accurately, and concisely based ONLY on the above numbers."
        )

        try:
            resp = self._model.generate_content(
                context_prompt,
                generation_config={"temperature": 0.2, "max_output_tokens": 2048}
            )
            return resp.text.strip() if resp and resp.text else "Unable to generate response."
        except Exception as e:
            return f"Copilot error: {e}. All operational parameters remain as calculated."
