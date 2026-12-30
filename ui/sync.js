/* Flow Browser - sinkronisasi lewat Google Drive milik pengguna. Pekerjaannya di sinkron.rs; di sini baris Pengaturan dan penerapan hasilnya. */

let syncState = { ready: false };

function showSyncState(state) {
    const before = Boolean(syncState.expired);
    syncState = state || { ready: false };
    const text = $('sync-status');
    if (text) text.textContent = syncText();
    if (before !== Boolean(syncState.expired) && activePage === 'settings') refreshActivePageView();
}

function syncText() {
    if (!syncState.on) return 'Bookmark, riwayat, dan setelan disimpan di folder khusus Flow di Google Drive-mu. Flow tidak bisa membuka berkas Drive yang lain, dan sandi tidak ikut.';
    if (syncState.error) return syncState.error;
    return syncState.time ? `${syncState.email || 'Google'}, terakhir ${new Date(syncState.time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : 'Menyinkronkan...';
}

async function syncLogin(button) {
    button.disabled = true;
    toast('Pilih akunmu di tab Google yang terbuka.', 6000);
    const state = await pufu.sync.login();
    if (state?.error && !state.on) toast(state.error, 6000);
    else { showSyncState(state); toast('Sinkronisasi menyala. Masuk dengan akun yang sama di komputer lain.', 6000); }
    button.disabled = false;
    refreshActivePageView();
}

async function syncLogout() {
    const ok = await openDialog({ title: 'Berhenti menyinkronkan?', message: 'Bookmark, riwayat, dan setelan di komputer ini tetap ada. Salinannya di Google Drive juga tetap ada untuk komputer lain.', okText: 'Berhenti' });
    if (ok) stopSync(false);
}

async function eraseSync() {
    const ok = await openDialog({ title: 'Hapus salinan di Google Drive?', message: 'Salinan di Drive dihapus permanen dan sinkronisasi di komputer ini berhenti. Isi di komputer ini tetap ada.', okText: 'Hapus salinan' });
    if (ok) stopSync(true);
}

async function stopSync(erase) {
    const state = await pufu.sync.logout(erase);
    if (state?.error) { toast(state.error, 6000); return; }
    showSyncState(state);
    refreshActivePageView();
}

/** Kosong selama versi ini belum punya id Google. */
function syncRows() {
    if (!syncState.ready || App.isGuest || App.isPrivate) return [];
    const buttons = Object.assign(document.createElement('div'), { className: 'button-pair' });
    if (syncState.on && !syncState.expired) buttons.append(settingButton('Sinkronkan', () => { showSyncState({ ...syncState, time: 0, error: null }); pufu.sync.now(); }), settingButton('Berhenti', syncLogout));
    else { const enter = settingButton('Masuk dengan Google', () => syncLogin(enter)); buttons.append(enter); if (syncState.on) buttons.append(settingButton('Berhenti', syncLogout)); }
    const row = makeSettingsRow('Sinkronisasi', syncText(), buttons);
    row.querySelector('span').id = 'sync-status';
    return [glyphRow('globe', row), ...(syncState.on ? [glyphRow('ban', makeSettingsRow('Salinan di Google Drive', 'Hapus kalau tidak ingin memakai sinkronisasi lagi.', settingButton('Hapus salinan', eraseSync)))] : [])];
}

document.addEventListener('DOMContentLoaded', async () => {
    pufu.on.syncState(showSyncState);
    pufu.on.synced(async (changed) => {
        await refreshBookmarks();
        if (!Object.keys(changed).length) return;
        Object.assign(App.settings, changed);
        await pufu.settings.set(changed);
        applyTheme(App.settings.theme);
        applyLook();
        paintMenuShortcuts();
    });
    showSyncState(await pufu.sync.status());
});
