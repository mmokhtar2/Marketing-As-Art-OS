import { Card } from './Card';

export const TrendAlerts = () => {
  return (
    <div className="space-y-4">
      <Card className="border-red-500/30 bg-red-500/5" title="Neural Threat Detection">
        <div className="flex justify-between items-center">
          <div>
            <p className="text-white text-xs font-bold uppercase tracking-widest">Social Shift Detected</p>
            <p className="text-white/50 text-[10px]">Competitor engagement spiking in GCC region.</p>
          </div>
          <div className="h-2 w-2 rounded-full bg-red-500 animate-ping" />
        </div>
      </Card>
    </div>
  );
};