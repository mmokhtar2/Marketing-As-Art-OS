import { Shield, Smartphone, Monitor } from 'lucide-react';

export default function SecurityPage() {
  return (
    <>
      <div 
        className="fixed inset-0 z-[-1] bg-cover bg-center opacity-40 mix-blend-screen"
        style={{ backgroundImage: `url('/assets/security.jpg')` }}
      />
      
      <div className="p-8 max-w-5xl mx-auto">
        <div className="bg-transparent p-8 rounded-2xl border border-orange-500/20">
          <div className="flex justify-between items-center mb-8 border-b border-white/10 pb-6">
            <h1 className="text-3xl font-bold tracking-widest uppercase flex items-center">
              <Shield className="w-8 h-8 mr-3 text-orange-400 glow-gold" />
              Security & Access
            </h1>
            <span className="px-4 py-2 bg-green-500/10 text-green-400 border border-green-500/30 rounded-lg text-sm flex items-center glow-emerald">
              <Shield className="w-4 h-4 mr-2" /> SECURE
            </span>
          </div>

          <div className="space-y-8">
            <div>
              <h3 className="text-orange-400 text-sm uppercase tracking-wider mb-4 flex items-center">
                <Shield className="w-4 h-4 mr-2" /> Authentication Security
              </h3>
              <div className="space-y-4">
                <div className="flex items-center justify-between bg-transparent border border-white/5 p-4 rounded-xl">
                  <div>
                    <h4 className="font-semibold text-gray-200">Two-Factor Authentication (2FA)</h4>
                    <p className="text-sm text-gray-500">Secured</p>
                  </div>
                  <div className="flex items-center space-x-4">
                    <span className="text-green-400 text-sm flex items-center glow-emerald">
                      <span className="w-2 h-2 rounded-full bg-green-400 mr-2"></span> ENABLED
                    </span>
                    <button className="px-4 py-2 bg-orange-500/20 border border-orange-500/50 text-orange-400 rounded-lg text-sm hover:bg-orange-500/30 transition">
                      Manage
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div>
              <h3 className="text-gray-400 text-sm uppercase tracking-wider mb-4 flex items-center">
                <Monitor className="w-4 h-4 mr-2" /> Active Sessions
              </h3>
              <div className="space-y-2">
                {[
                  { device: 'Desktop', browser: 'Chrome / Windows', loc: 'New York, USA', time: '5 min ago', icon: Monitor },
                ].map((session, i) => {
                  const Icon = session.icon;
                  return (
                    <div key={i} className="flex items-center justify-between bg-transparent border border-white/5 p-4 rounded-xl">
                      <div className="flex items-center space-x-4 w-1/3">
                        <Icon className="w-6 h-6 text-gray-400" />
                        <div>
                          <h4 className="font-semibold text-gray-200">{session.device}</h4>
                          <p className="text-xs text-gray-500">Active session</p>
                        </div>
                      </div>
                      <div className="w-1/3 text-sm text-gray-400">{session.browser}</div>
                      <button className="px-4 py-2 bg-white/5 border border-white/10 text-orange-400 rounded-lg text-xs uppercase hover:bg-white/10 transition">
                        Terminate
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}