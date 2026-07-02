import { useState } from 'react';

export const useNeuralEngine = () => {
  const [isOrchestrating, setIsOrchestrating] = useState(false);
  const [output, setOutput] = useState<any>(null);

  const synthesize = async (prompt: string, type: 'STRATEGY' | 'CREATIVE' | 'ANALYSIS') => {
    setIsOrchestrating(true);
    try {
      const response = await fetch('/api/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, type }),
      });
      const data = await response.json();
      setOutput(data);
      return data;
    } catch (error) {
      console.error("Neural Drift Detected:", error);
    } finally {
      setIsOrchestrating(false);
    }
  };

  return { synthesize, isOrchestrating, output };
};