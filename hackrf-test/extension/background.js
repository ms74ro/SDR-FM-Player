// SDR Radio Player – Copyright (c) 2026 ms74ro – licență MIT (vezi LICENSE)
// Click pe iconiță: deschide playerul într-o fereastră proprie (implicit) sau într-un tab,
// după setarea „Deschide în tab” din player. Dacă e deja deschis, îl aduce în față.
chrome.action.onClicked.addListener(async () => {
  const url = chrome.runtime.getURL('player.html');
  try {
    const ctxs = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
    if (ctxs.length && ctxs[0].tabId >= 0) {
      await chrome.tabs.update(ctxs[0].tabId, { active: true });
      if (ctxs[0].windowId >= 0) await chrome.windows.update(ctxs[0].windowId, { focused: true });
      return;
    }
  } catch (e) { /* deschidem unul nou */ }

  let cfg = {};
  try { cfg = (await chrome.storage.local.get('cfg')).cfg || {}; } catch (e) { /* implicit */ }

  if (cfg.openInTab) {
    await chrome.tabs.create({ url });
    return;
  }
  const w = cfg.win || {};
  const opts = { url, type: 'popup', width: w.width || 1280, height: w.height || 820, focused: true };
  if (Number.isFinite(w.left) && Number.isFinite(w.top)) { opts.left = w.left; opts.top = w.top; }
  try {
    await chrome.windows.create(opts);
  } catch (e) {
    // poziție invalidă (ex. monitor deconectat): deschidem fără poziție
    delete opts.left; delete opts.top;
    await chrome.windows.create(opts);
  }
});
