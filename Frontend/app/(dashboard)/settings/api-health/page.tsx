import React from 'react';
import { CheckCircle2, AlertCircle } from 'lucide-react';

export default function ApiHealthSettings() {
  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-semibold text-white mb-1">API Health & Status</h2>
          <p className="text-sm text-gray-400">Monitor your API uptime and performance metrics.</p>
        </div>
        <div className="flex items-center gap-2 px-3 py-1.5 bg-green-500/10 text-green-500 rounded-full text-sm font-medium border border-green-500/20">
          <CheckCircle2 size={16} />
          <span>All Systems Operational</span>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        {[
          { label: 'Uptime (30d)', value: '99.99%', color: 'text-green-400' },
          { label: 'Avg. Response', value: '124 ms', color: 'text-white' },
          { label: 'Failed Requests', value: '0.01%', color: 'text-yellow-500' }
        ].map((stat, idx) => (
          <div key={idx} className="p-5 bg-transparent border border-gray-800 rounded-xl">
            <p className="text-sm text-gray-500 mb-2">{stat.label}</p>
            <p className={`text-2xl font-bold ${stat.color}`}>{stat.value}</p>
          </div>
        ))}
      </div>

      <div className="pt-6 border-t border-gray-800">
        <h3 className="font-medium text-white mb-4">Recent API Events</h3>
        <div className="space-y-3">
          {[
            { status: 'success', text: 'Daily database backup completed', time: '2 hours ago' },
            { status: 'warning', text: 'High latency detected on /api/users', time: 'Yesterday at 14:30' }
          ].map((event, idx) => (
            <div key={idx} className="flex items-center gap-4 p-4 bg-transparent rounded-lg border border-gray-800">
              {event.status === 'success' ? (
                <CheckCircle2 className="text-green-500" size={18} />
              ) : (
                <AlertCircle className="text-yellow-500" size={18} />
              )}
              <div className="flex-1">
                <p className="text-sm text-white">{event.text}</p>
              </div>
              <span className="text-xs text-gray-500">{event.time}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}