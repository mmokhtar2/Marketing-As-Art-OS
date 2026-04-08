export default function IntegrationsPage() {
  const adPlatforms = [
    { name: 'Meta Ads', status: 'Connected', time: 'Synced 5 min ago', color: 'text-green-400', dot: 'bg-green-400' },
    { name: 'Google Ads', status: 'Connected', time: 'Synced 12 min ago', color: 'text-green-400', dot: 'bg-green-400' },
    { name: 'TikTok Ads', status: 'Error', time: 'Last sync failed 1hr ago', color: 'text-red-400', dot: 'bg-red-400' },
    { name: 'LinkedIn Ads', status: 'Not Connected', time: 'Last synced 3 days ago', color: 'text-orange-400', dot: 'bg-orange-400' },
  ];

  return (
    <>
      <div 
        className="fixed inset-0 z-[-1] bg-cover bg-center opacity-40 mix-blend-screen"
        style={{ backgroundImage: `url('/assets/integeration.jpg')` }}
      />
      
      <div className="p-8 max-w-5xl mx-auto">
        <div className="bg-transparent p-8 rounded-2xl border border-orange-500/20">
          <div className="flex justify-between items-center mb-6">
            <h1 className="text-3xl font-bold tracking-widest uppercase italic">Integrations</h1>
            <input 
              type="text" 
              placeholder="Search integrations..." 
              className="bg-transparent border border-white/10 rounded-lg px-4 py-2 text-sm text-gray-300 focus:outline-none focus:border-orange-500/50"
            />
          </div>

          <div className="flex space-x-6 border-b border-white/10 pb-4 mb-6 text-sm font-medium tracking-wider">
            <button className="text-orange-400 border-b-2 border-orange-400 pb-4 -mb-4">ALL</button>
            <button className="text-gray-500 hover:text-gray-300">CONNECTED (12)</button>
            <button className="text-gray-500 hover:text-gray-300">NOT CONNECTED</button>
            <button className="text-gray-500 hover:text-gray-300">ERRORS</button>
          </div>

          <div className="space-y-6">
            <div>
              <h3 className="text-gray-400 text-sm uppercase tracking-wider mb-4 flex justify-between">
                Advertising Platforms
                <span className="text-xs flex items-center"><span className="w-2 h-2 rounded-full border border-gray-500 mr-2"></span> 4 INTEGRATIONS</span>
              </h3>
              <div className="space-y-2">
                {adPlatforms.map((platform) => (
                  <div key={platform.name} className="flex items-center justify-between bg-transparent border border-white/5 p-4 rounded-xl hover:border-white/10 transition-colors">
                    <div className="flex items-center w-1/4">
                      <div className="w-8 h-8 rounded bg-gray-800 mr-3"></div>
                      <span className="font-semibold text-gray-200">{platform.name}</span>
                    </div>
                    <div className="w-1/4 flex items-center">
                      <span className={`${platform.color} flex items-center text-sm`}>
                        <span className={`w-2 h-2 rounded-full ${platform.dot} mr-2`}></span>
                        {platform.status}
                      </span>
                    </div>
                    <div className="w-1/4 text-sm text-gray-500">{platform.time}</div>
                    <div className="w-1/4 flex justify-end space-x-2">
                      <button className="px-4 py-2 bg-white/5 border border-white/10 text-gray-300 rounded-lg text-sm hover:bg-white/10 transition">
                        {platform.status === 'Error' ? 'Reconnect' : platform.status === 'Not Connected' ? 'Connect' : 'Manage'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}