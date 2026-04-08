class PredictionEngine:
    def calculate_simulation(self, budget, cpc=1.15, conv_rate=0.024):
        clicks = budget / cpc
        conversions = clicks * conv_rate
        revenue = conversions * 500 # Est. LTV
        return {
            "budget": budget,
            "est_revenue": round(revenue, 2),
            "est_roi": round(revenue / budget, 2) if budget > 0 else 0
        }

prediction_engine = PredictionEngine()