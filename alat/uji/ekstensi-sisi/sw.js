self.ada={side:typeof chrome.sidePanel,isi:chrome.sidePanel?Object.keys(chrome.sidePanel):0,tabs:Object.keys(chrome.tabs||{}),win:typeof chrome.windows,action:Object.keys(chrome.action||{})};
chrome.sidePanel?.setPanelBehavior?.({openPanelOnActionClick:true}).catch(e=>self.galat=String(e));
chrome.runtime.onMessage.addListener((m,s,r)=>{ if(m==='buka'){ chrome.sidePanel.open({tabId:s.tab?.id}).then(()=>self.buka='ok',e=>self.buka=String(e)); r('ya'); } });
