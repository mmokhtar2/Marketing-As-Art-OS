from datetime import datetime

from app.services.supabase_client import db


class PredictionEngine:
    def calculate_simulation(self, budget, cpc=1.15, conv_rate=0.024):
        clicks = budget / cpc
        conversions = clicks * conv_rate
        revenue = conversions * 500  # Est. LTV

        return {
            "budget": budget,
            "est_revenue": round(revenue, 2),
            "est_roi": round(revenue / budget, 2) if budget > 0 else 0,
        }

    # =========================================================
    # ML LOOP — Prediction Outcome Storage
    # =========================================================

    def store_prediction_outcome(
        self,
        brand_id,
        output_id,
        model_used,
        predicted_score,
        task_type,
    ):
        payload = {
            "brand_id": brand_id,
            "output_id": output_id,
            "model_used": model_used,
            "predicted_score": predicted_score,
            "task_type": task_type,
            "timestamp": datetime.utcnow().isoformat(),
        }

        return (
            db.table("prediction_outcomes")
            .insert(payload)
            .execute()
        )

    # =========================================================
    # ML LOOP — Delta Calculation
    # =========================================================

    def calculate_delta(self, predicted, actual):
        return actual - predicted

    # =========================================================
    # ML LOOP — Update Real Outcomes
    # =========================================================

    def update_actual_outcome(
        self,
        output_id,
        actual_score,
        actual_metrics=None,
    ):
        existing = (
            db.table("prediction_outcomes")
            .select("predicted_score")
            .eq("output_id", output_id)
            .single()
            .execute()
        )

        if not existing.data:
            return {
                "success": False,
                "error": "Prediction outcome not found",
            }

        predicted = existing.data["predicted_score"]

        delta = self.calculate_delta(
            predicted,
            actual_score,
        )

        return (
            db.table("prediction_outcomes")
            .update(
                {
                    "actual_score": actual_score,
                    "delta": delta,
                    "actual_metrics": actual_metrics or {},
                }
            )
            .eq("output_id", output_id)
            .execute()
        )


prediction_engine = PredictionEngine()