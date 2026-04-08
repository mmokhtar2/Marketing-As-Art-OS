export default function NotificationsPage() {
  return (
    <>
      <div 
        className="fixed inset-0 z-[-1] bg-cover bg-center opacity-40 mix-blend-screen"
        style={{ backgroundImage: `url('/assets/notificatio.jpg')` }}
      />
      
      <div className="p-8 max-w-6xl mx-auto">
        <div className="neural-panel p-8 rounded-2xl border border-orange-500/20">
          <div className="flex justify-between items-center mb-8 border-b border-white/10 pb-6">
            <h1 className="text-3xl font-bold tracking-widest uppercase text-orange-400 glow-gold">
              Notifications & Alerts
            </h1>
            <div className="flex items-center space-x-3 bg-black/50 px-4 py-2 rounded-full border border-white/10">
              <span className="text-sm text-gray-400">Enable All / Disable All</span>
              <div className="w-10 h-5 bg-blue-500/30 rounded-full flex items-center p-1 cursor-pointer border border-blue-500/50">
                <div className="w-4 h-4 bg-blue-400 rounded-full transform translate-x-4 shadow-[0_0_10px_rgba(96,165,250,0.8)]"></div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {/* Delivery Channels */}
            <div className="space-y-4">
              <h3 className="text-gray-400 text-sm uppercase tracking-wider mb-4 border-b border-white/10 pb-2">Delivery Channels</h3>
              {[
                { name: 'Email Notifications', desc: 'Receive alerts via email' },
                { name: 'Push Notifications', desc: 'Receive alerts on your devices' },
                { name: 'SMS Alerts', desc: 'Receive alerts via SMS' }
              ].map(item => (
                <div key={item.name} className="flex justify-between items-center">
                  <div>
                    <h4 className="text-gray-200 text-sm font-medium">{item.name}</h4>
                    <p className="text-xs text-gray-500">{item.desc}</p>
                  </div>
                  <div className="w-10 h-5 bg-blue-500/30 rounded-full flex items-center p-1 border border-blue-500/50">
                    <div className="w-4 h-4 bg-blue-400 rounded-full transform translate-x-4 glow-blue"></div>
                  </div>
                </div>
              ))}
            </div>

            {/* Campaign Alerts */}
            <div className="space-y-4">
              <h3 className="text-gray-400 text-sm uppercase tracking-wider mb-4 border-b border-white/10 pb-2">Campaign Alerts</h3>
              {[
                { name: 'Campaign performance drops', active: true },
                { name: 'Campaign success milestones', active: true },
                { name: 'Budget exhaustion warnings', active: false, color: 'orange' }
              ].map(item => (
                <div key={item.name} className="flex justify-between items-center">
                  <h4 className="text-gray-200 text-sm font-medium">{item.name}</h4>
                  <div className={`w-10 h-5 rounded-full flex items-center p-1 border ${item.color === 'orange' ? 'bg-orange-500/30 border-orange-500/50' : 'bg-blue-500/30 border-blue-500/50'}`}>
                    <div className={`w-4 h-4 rounded-full transform translate-x-4 shadow-lg ${item.color === 'orange' ? 'bg-orange-400' : 'bg-blue-400'}`}></div>
                  </div>
                </div>
              ))}
            </div>

            {/* System Alerts */}
            <div className="space-y-4">
              <h3 className="text-gray-400 text-sm uppercase tracking-wider mb-4 border-b border-white/10 pb-2">System Alerts</h3>
               {[
                { name: 'API failures', active: true, color: 'blue' },
                { name: 'Integration errors', active: false, color: 'orange' },
                { name: 'System downtime', active: false, color: 'orange' }
              ].map(item => (
                <div key={item.name} className="flex justify-between items-center">
                  <h4 className="text-gray-200 text-sm font-medium">{item.name}</h4>
                  <div className={`w-10 h-5 rounded-full flex items-center p-1 border ${item.color === 'orange' ? 'bg-orange-500/30 border-orange-500/50' : 'bg-blue-500/30 border-blue-500/50'}`}>
                    <div className={`w-4 h-4 rounded-full transform translate-x-4 shadow-lg ${item.color === 'orange' ? 'bg-orange-400' : 'bg-blue-400'}`}></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}