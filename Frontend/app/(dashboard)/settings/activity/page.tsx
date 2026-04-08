import { Activity as ActivityIcon, Clock } from 'lucide-react';

export default function ActivityPage() {
  const logs = [
    { action: 'User login detected from new IP', time: '10 mins ago', status: 'Warning', color: 'text-orange-400' },
    { action: 'API key "Production_Key" rotated', time: '2 hours ago', status: 'Success', color: 'text-green-400' },
    { action: 'Campaign "Summer Sale" auto-paused due to budget', time: 'Yesterday', status: 'Info', color: 'text-blue-400' },
    { action: 'Failed webhook delivery to HubSpot', time: '2 days ago', status: 'Error', color: 'text-red-400' },
  ];

  return (
    <>
      <div 
        className="fixed inset-0 z-[-1] bg-cover bg-center opacity-40 mix-blend-screen"
        style={{ backgroundImage: `url('/assets/activity.jpg')` }}
      />
      
      <div className="p-8 max-w-4xl mx-auto">
        <div className="bg-transparent p-8 rounded-2xl border border-white/10">
          <div className="flex items-center mb-8 border-b border-white/10 pb-6">
            <ActivityIcon className="w-8 h-8 mr-3 text-white glow-emerald" />
            <h1 className="text-3xl font-bold tracking-widest uppercase">System Activity</h1>
          </div>
          
          <div className="space-y-4">
            {logs.map((log, index) => (
              <div 
                key={index} 
                className="flex items-center justify-between p-4 bg-transparent border border-white/5 rounded-xl hover:border-white/10 transition-colors"
              >
                <div className="flex items-center">
                  <Clock className="w-5 h-5 text-gray-500 mr-4" />
                  <div>
                    <p className="font-medium text-gray-200 tracking-wide">{log.action}</p>
                    <p className="text-xs text-gray-500 mt-1">{log.time}</p>
                  </div>
                </div>
                <div>
                  <span className={`px-3 py-1 rounded-full text-xs font-semibold border border-current ${log.color} bg-transparent`}>
                    {log.status.toUpperCase()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}