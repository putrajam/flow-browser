// ==UserScript==
// @name Uji GM
// @version 1.2
// @match http://127.0.0.1/*
// @grant GM_setValue
// @grant GM_getValue
// @grant GM_xmlhttpRequest
// @grant GM_addStyle
// ==/UserScript==
const n = GM_getValue('n', 0) + 1; GM_setValue('n', n);
GM_addStyle('body{background:rgb(1,2,3)}');
document.body.dataset.n = n;
document.body.dataset.bocor = String(typeof window.rahasiaHalaman);
GM_xmlhttpRequest({ url: '/data.txt', onload: (r) => { document.body.dataset.sama = r.responseText; } });
GM_xmlhttpRequest({ url: 'http://localhost:9390/data.txt', onload: (r) => { document.body.dataset.lain = r.responseText; }, onerror: (r) => { document.body.dataset.lain = 'galat ' + r.error; } });
