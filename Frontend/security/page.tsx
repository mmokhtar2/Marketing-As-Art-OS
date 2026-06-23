import React from 'react';
import { Smartphone, Laptop } from 'lucide-react';

export default function SecuritySettings() {
  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div>
        <h2 className="text-xl font-semibold text-white mb-1">Security & Access</h2>
        <p className="text-sm text-gray-400">Manage your passwords and secure your account.</p>
      </div>

      <div className="p-5 bg-[#0b0f19] border border-gray-800 rounded-xl flex items-center justify-between">
        <div>
          <h3 className="font-medium text-white">Two-Factor Authentication (2FA)</h3>
          <p className="text-sm text-gray-400 mt-1">Add an extra layer of security to your account.</p>
        </div>
        <button className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition">
          Enable 2FA
        </button>
      </div>

      <div>
        <h3 className="font-medium text-white mb-4">Active Sessions</h3>
        <div className="space-y-3">
          {[
            { device: 'MacBook Pro - Chrome', location: 'Dubai, UAE', time: 'Active now', icon: Laptop, active: true },
            { device: 'iPhone 13 - Safari', location: 'Dubai, UAE', time: 'Last active 2 hours ago', icon: Smartphone, active: false }
          ].map((session, idx) => {
            const Icon = session.icon;
            return (
              <div key={idx} className="flex items-center justify-between p-4 bg-[#0b0f19] border border-gray-800 rounded-xl">
                <div className="flex items-center gap-4">
                  <div className={`p-2 rounded-lg ${session.active ? 'bg-green-500/10 text-green-500' : 'bg-gray-800 text-gray-400'}`}>
                    <Icon size={20} />
                  </div>
                  <div>
                    <p className="text-white text-sm font-medium">{session.device}</p>
                    <p className="text-xs text-gray-500">{session.location} • {session.time}</p>
                  </div>
                </div>
                {!session.active && (
                  <button className="text-sm text-gray-400 hover:text-red-500 transition">Revoke</button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}