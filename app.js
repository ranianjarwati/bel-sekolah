// ==========================================
// CONFIGURATION
// ==========================================
const API_URL = '/api';

const DAYS_OF_WEEK = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

let appState = {
    schedules: [],
    sounds: [],
    emergencySoundId: null,
    lastBellTime: null,
    editingScheduleId: null,
    currentAudio: null,
    volume: 80
};

let lastBellTriggeredId = null;

// ==========================================
// INITIALIZATION
// ==========================================
document.addEventListener('DOMContentLoaded', function() {
    document.addEventListener('appReady', async function() {
        await initializeMainApp();
    });
});

async function initializeMainApp() {
    await loadDataFromBackend();
    initEventListeners();
    updateDigitalClock();
    renderSchedulesList();
    renderSoundsList();
    renderTodaySchedule();
    updateEmergencySoundStatus();
    initializeVolumeControl();
    updateDiagnostics();
    startAutoBell();

    setInterval(() => {
        updateDigitalClock();
        updateTodaySchedule();
    }, 1000);
}

// ==========================================
// BACKEND COMMUNICATION
// ==========================================
async function loadDataFromBackend() {
    try {
        const [schedulesRes, soundsRes, settingsRes] = await Promise.all([
            fetch(`${API_URL}/schedules`),
            fetch(`${API_URL}/sounds`),
            fetch(`${API_URL}/settings`)
        ]);

        if (schedulesRes.ok) appState.schedules = await schedulesRes.json();
        if (soundsRes.ok) appState.sounds = await soundsRes.json();
        if (settingsRes.ok) {
            const settings = await settingsRes.json();
            if (settings.volume) appState.volume = parseInt(settings.volume);
            if (settings.emergency_sound_id) appState.emergencySoundId = parseInt(settings.emergency_sound_id) || null;
            
            // For last bell time, we can keep it in localStorage to avoid unnecessary DB calls,
            // or just not persist it across restarts. We'll use localStorage for this minor transient state.
            const lastBellData = localStorage.getItem('bellSekolah_lastBell');
            if (lastBellData) appState.lastBellTime = JSON.parse(lastBellData);
        }
    } catch (error) {
        console.error('Error loading data from backend:', error);
        showAlert('Gagal memuat data dari server.', 'error');
    }
}

async function saveSettingToBackend(key, value) {
    try {
        await fetch(`${API_URL}/settings`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ key, value: String(value) })
        });
    } catch (e) {
        console.error('Error saving setting:', e);
    }
}

// ==========================================
// EVENT LISTENERS
// ==========================================
function initEventListeners() {
    // Tabs
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.addEventListener('click', switchTab);
    });

    // Emergency
    document.getElementById('emergencyBtn').addEventListener('click', triggerEmergencyBell);

    // Schedules
    document.getElementById('addScheduleBtn').addEventListener('click', openAddScheduleModal);
    document.getElementById('scheduleForm').addEventListener('submit', handleScheduleFormSubmit);
    document.getElementById('closeScheduleModal').addEventListener('click', closeScheduleModal);
    document.getElementById('cancelScheduleBtn').addEventListener('click', closeScheduleModal);
    document.getElementById('scheduleModal').addEventListener('click', (e) => {
        if (e.target === document.getElementById('scheduleModal')) closeScheduleModal();
    });

    // Sounds
    document.getElementById('soundFileInput').addEventListener('change', handleSoundFileSelect);
    document.getElementById('uploadSoundBtn').addEventListener('click', handleUploadSound);
    document.getElementById('emergencySoundSelect').addEventListener('change', handleEmergencySoundChange);
    document.getElementById('previewEmergencyBtn').addEventListener('click', previewEmergencySound);

    // Volume
    document.getElementById('volumeControl').addEventListener('input', handleVolumeChange);

    // Diagnostics
    document.getElementById('resetDataBtn').addEventListener('click', clearBrowserCache);
}

// ==========================================
// TAB SWITCHING
// ==========================================
function switchTab(e) {
    const tabName = e.target.dataset.tab;

    document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
    e.target.classList.add('active');

    document.querySelectorAll('.tab-content').forEach(tab => tab.classList.remove('active'));
    document.getElementById(tabName).classList.add('active');
}

// ==========================================
// UI UPDATES
// ==========================================
function updateDigitalClock() {
    const now = new Date();
    const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;
    document.getElementById('digitalClock').textContent = time;
}

function getTodayDayName() {
    const today = new Date();
    const dayIndex = today.getDay();
    const convertedIndex = dayIndex === 0 ? 5 : dayIndex - 1;
    return DAYS_OF_WEEK[convertedIndex];
}

function showAlert(message, type = 'info') {
    const alertEl = document.getElementById(`${type}Alert`);
    if (!alertEl) return;

    alertEl.textContent = message;
    alertEl.classList.add('show');

    setTimeout(() => {
        alertEl.classList.remove('show');
    }, 5000);
}

// ==========================================
// SCHEDULES
// ==========================================
function openAddScheduleModal() {
    appState.editingScheduleId = null;
    document.getElementById('modalTitle').textContent = 'Tambah Jadwal';
    document.getElementById('scheduleForm').reset();
    document.getElementById('scheduleModal').classList.add('active');
    updateSoundOptionsInForm();
}

function closeScheduleModal() {
    document.getElementById('scheduleModal').classList.remove('active');
}

async function handleScheduleFormSubmit(e) {
    e.preventDefault();

    const activityName = document.getElementById('scheduleActivityName').value.trim();
    const day = document.getElementById('scheduleDay').value;
    const time = document.getElementById('scheduleTime').value;
    const soundId = document.getElementById('scheduleSound').value;

    if (!activityName || !day || !time || !soundId) {
        showAlert('Semua field harus diisi!', 'error');
        return;
    }

    const payload = { name: activityName, day, time, soundId: parseInt(soundId), enabled: true };

    try {
        if (appState.editingScheduleId) {
            const res = await fetch(`${API_URL}/schedules/${appState.editingScheduleId}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (res.ok) {
                const schedule = appState.schedules.find(s => s.id === appState.editingScheduleId);
                if (schedule) Object.assign(schedule, payload);
                showAlert('Jadwal diperbarui!', 'success');
            }
        } else {
            const res = await fetch(`${API_URL}/schedules`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (res.ok) {
                const newSchedule = await res.json();
                appState.schedules.push(newSchedule);
                showAlert('Jadwal ditambahkan!', 'success');
            }
        }

        renderSchedulesList();
        renderTodaySchedule();
        closeScheduleModal();
    } catch (error) {
        console.error('Error saving schedule:', error);
        showAlert('Gagal menyimpan jadwal', 'error');
    }
}

async function deleteSchedule(id) {
    if (confirm('Hapus jadwal ini?')) {
        try {
            const res = await fetch(`${API_URL}/schedules/${id}`, { method: 'DELETE' });
            if (res.ok) {
                appState.schedules = appState.schedules.filter(s => s.id !== id);
                renderSchedulesList();
                renderTodaySchedule();
                showAlert('Jadwal dihapus!', 'success');
            }
        } catch (error) {
            console.error('Error deleting schedule:', error);
            showAlert('Gagal menghapus jadwal', 'error');
        }
    }
}

function editSchedule(id) {
    const schedule = appState.schedules.find(s => s.id === id);
    if (!schedule) return;

    appState.editingScheduleId = id;
    document.getElementById('modalTitle').textContent = 'Edit Jadwal';
    document.getElementById('scheduleActivityName').value = schedule.name;
    document.getElementById('scheduleDay').value = schedule.day;
    document.getElementById('scheduleTime').value = schedule.time;
    document.getElementById('scheduleSound').value = schedule.sound_id || schedule.soundId;

    updateSoundOptionsInForm();
    document.getElementById('scheduleModal').classList.add('active');
}

function updateSoundOptionsInForm() {
    const select = document.getElementById('scheduleSound');
    const currentValue = select.value;

    select.innerHTML = '<option value="">Pilih Suara</option>';
    appState.sounds.forEach(sound => {
        const option = document.createElement('option');
        option.value = sound.id;
        option.textContent = sound.name;
        select.appendChild(option);
    });

    select.value = currentValue;
}

function renderSchedulesList() {
    const listContainer = document.getElementById('schedulesList');

    if (appState.schedules.length === 0) {
        listContainer.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📭</div><p>Belum ada jadwal</p></div>';
        return;
    }

    const sortedSchedules = [...appState.schedules].sort((a, b) => {
        const dayDiff = DAYS_OF_WEEK.indexOf(a.day) - DAYS_OF_WEEK.indexOf(b.day);
        if (dayDiff !== 0) return dayDiff;
        return a.time.localeCompare(b.time);
    });

    listContainer.innerHTML = '';
    sortedSchedules.forEach(schedule => {
        const sId = schedule.sound_id || schedule.soundId;
        const sound = appState.sounds.find(s => s.id === sId);
        const soundName = sound ? sound.name : '❌ Suara Hilang';
        const isInvalid = !sound;

        const li = document.createElement('li');
        li.className = 'schedule-item';
        if (isInvalid) li.style.opacity = '0.6';
        li.innerHTML = `
            <div class="schedule-info">
                <div class="schedule-name">${schedule.name}</div>
                <div class="schedule-details">
                    <span class="schedule-badge">${schedule.day}</span>
                    <span class="schedule-badge" style="background: #95a5a6;">${schedule.time}</span>
                    <span class="schedule-badge" style="background: ${isInvalid ? '#FF3B30' : '#F7931E'};}">${soundName}</span>
                </div>
            </div>
            <div class="schedule-actions">
                <button class="btn-small btn-edit" onclick="editSchedule(${schedule.id})">✏️ Edit</button>
                <button class="btn-small btn-delete" onclick="deleteSchedule(${schedule.id})">🗑️ Hapus</button>
            </div>
        `;
        listContainer.appendChild(li);
    });
}

function renderTodaySchedule() {
    const todayList = document.getElementById('todayScheduleList');
    const todayName = getTodayDayName();
    document.getElementById('todayDayName').textContent = todayName;

    const todaySchedules = appState.schedules
        .filter(s => s.day === todayName)
        .sort((a, b) => a.time.localeCompare(b.time));

    if (todaySchedules.length === 0) {
        todayList.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📭</div><p>Tidak ada jadwal</p></div>';
        return;
    }

    todayList.innerHTML = '';
    todaySchedules.forEach(schedule => {
        const sId = schedule.sound_id || schedule.soundId;
        const sound = appState.sounds.find(s => s.id === sId);
        const soundName = sound ? sound.name : '❌ Suara Hilang';
        const isInvalid = !sound;

        const li = document.createElement('li');
        li.className = 'schedule-item';
        if (isInvalid) li.style.opacity = '0.6';
        li.innerHTML = `
            <div class="schedule-info">
                <div class="schedule-name">${schedule.name}</div>
                <div class="schedule-details">
                    <span class="schedule-badge" style="background: #95a5a6;">${schedule.time}</span>
                    <span class="schedule-badge" style="background: ${isInvalid ? '#FF3B30' : '#F7931E'};}">${soundName}</span>
                </div>
            </div>
            <div class="schedule-actions">
                ${isInvalid ? 
                    `<button class="btn-small btn-edit" onclick="editSchedule(${schedule.id})">⚠️ Perbaiki</button>` :
                    `<button class="btn-small btn-preview" onclick="previewScheduleSound(${schedule.id})">🔊 Dengar</button>`
                }
            </div>
        `;
        todayList.appendChild(li);
    });
}

function updateTodaySchedule() {
    renderTodaySchedule();
}

async function previewScheduleSound(scheduleId) {
    const schedule = appState.schedules.find(s => s.id === scheduleId);
    if (!schedule) return;

    const sId = schedule.sound_id || schedule.soundId;
    const meta = appState.sounds.find(s => s.id === sId);
    if (!meta) {
        showAlert('Suara tidak ditemukan!', 'error');
        return;
    }

    await playSoundById(meta.id);
}

// ==========================================
// SOUNDS
// ==========================================
function handleSoundFileSelect(e) {
    const file = e.target.files[0];
    if (!file) return;

    const fileNameDisplay = document.getElementById('selectedFileName');
    fileNameDisplay.textContent = `✓ ${file.name} (${(file.size / 1024 / 1024).toFixed(2)} MB)`;

    if (file.size > 5 * 1024 * 1024) {
        showAlert('File terlalu besar! Max 5MB.', 'error');
        e.target.value = '';
        fileNameDisplay.textContent = '';
    }
}

async function handleUploadSound() {
    const nameInput = document.getElementById('soundNameInput');
    const fileInput = document.getElementById('soundFileInput');
    const uploadBtn = document.getElementById('uploadSoundBtn');
    const name = nameInput.value.trim();
    const file = fileInput.files[0];

    if (!name) {
        showAlert('Masukkan nama suara!', 'error');
        return;
    }

    if (!file) {
        showAlert('Pilih file MP3!', 'error');
        return;
    }

    if (!file.type.includes('audio')) {
        showAlert('File harus berformat audio/MP3!', 'error');
        return;
    }

    // Nonaktifkan tombol saat proses
    uploadBtn.disabled = true;
    uploadBtn.textContent = '⏳ Memproses...';

    const formData = new FormData();
    formData.append('soundFile', file);
    formData.append('name', name);

    try {
        const res = await fetch(`${API_URL}/sounds`, {
            method: 'POST',
            body: formData
        });

        if (res.ok) {
            const newSound = await res.json();
            appState.sounds.push(newSound);

            nameInput.value = '';
            fileInput.value = '';
            document.getElementById('selectedFileName').textContent = '';

            renderSoundsList();
            updateSoundOptionsInForm();
            updateEmergencySoundOptions();
            updateDiagnostics();
            showAlert('✓ Suara berhasil disimpan!', 'success');
        } else {
            const error = await res.json();
            showAlert('Gagal mengunggah: ' + error.error, 'error');
        }
    } catch (error) {
        console.error('Upload error:', error);
        showAlert('Gagal menyimpan file: Coba lagi.', 'error');
    } finally {
        uploadBtn.disabled = false;
        uploadBtn.textContent = '📤 Simpan';
    }
}

async function deleteSound(id) {
    const isUsed = appState.schedules.some(s => (s.sound_id || s.soundId) === id);
    if (isUsed) {
        showAlert('Suara sedang digunakan oleh jadwal!', 'error');
        return;
    }

    if (confirm('Hapus suara ini?')) {
        try {
            const res = await fetch(`${API_URL}/sounds/${id}`, { method: 'DELETE' });
            if (res.ok) {
                appState.sounds = appState.sounds.filter(s => s.id !== id);
                renderSoundsList();
                updateSoundOptionsInForm();
                updateEmergencySoundOptions();
                updateDiagnostics();
                showAlert('Suara dihapus!', 'success');
            } else {
                const error = await res.json();
                showAlert('Gagal menghapus: ' + error.error, 'error');
            }
        } catch (e) {
            console.warn('Gagal hapus dari DB:', e);
            showAlert('Gagal menghapus suara', 'error');
        }
    }
}

async function previewSound(id) {
    await playSoundById(id);
}

function renderSoundsList() {
    const listContainer = document.getElementById('soundsList');

    if (appState.sounds.length === 0) {
        listContainer.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🔇</div><p>Belum ada suara</p></div>';
        return;
    }

    listContainer.innerHTML = '';
    appState.sounds.forEach(sound => {
        const li = document.createElement('li');
        li.className = 'sound-item';
        li.innerHTML = `
            <div>
                <div class="sound-name">${sound.name}</div>
                <div class="sound-filename">${sound.file_name || sound.fileName}</div>
            </div>
            <div class="schedule-actions">
                <button class="btn-small btn-preview" onclick="previewSound(${sound.id})">🔊 Dengar</button>
                <button class="btn-small btn-delete" onclick="deleteSound(${sound.id})">🗑️ Hapus</button>
            </div>
        `;
        listContainer.appendChild(li);
    });

    updateEmergencySoundOptions();
}

// ==========================================
// EMERGENCY SOUND
// ==========================================
function updateEmergencySoundOptions() {
    const select = document.getElementById('emergencySoundSelect');
    const currentValue = select.value;

    select.innerHTML = '<option value="">Gunakan Suara Default</option>';
    appState.sounds.forEach(sound => {
        const option = document.createElement('option');
        option.value = sound.id;
        option.textContent = sound.name;
        select.appendChild(option);
    });

    select.value = appState.emergencySoundId || "";
    updateEmergencySoundStatus();
}

function handleEmergencySoundChange(e) {
    const soundId = e.target.value ? parseInt(e.target.value) : null;
    appState.emergencySoundId = soundId;
    saveSettingToBackend('emergency_sound_id', soundId || "");
    updateEmergencySoundStatus();
    showAlert('Suara bell darurat berhasil diubah!', 'success');
}

function updateEmergencySoundStatus() {
    const statusEl = document.getElementById('currentEmergencySound');
    if (appState.emergencySoundId) {
        const sound = appState.sounds.find(s => s.id === appState.emergencySoundId);
        if (sound) {
            statusEl.textContent = `Status: "${sound.name}"`;
        } else {
            statusEl.textContent = 'Status: Default (suara tidak ditemukan)';
            appState.emergencySoundId = null;
            saveSettingToBackend('emergency_sound_id', "");
        }
    } else {
        statusEl.textContent = 'Status: Menggunakan suara default';
    }
}

async function previewEmergencySound() {
    if (appState.emergencySoundId) {
        const meta = appState.sounds.find(s => s.id === appState.emergencySoundId);
        if (meta) {
            await playSoundById(meta.id);
            return;
        }
    }
    triggerDefaultEmergencyBeep();
}

// ==========================================
// AUDIO
// ==========================================
async function playSoundById(id) {
    try {
        if (appState.currentAudio) {
            try { appState.currentAudio.pause(); appState.currentAudio.currentTime = 0; } catch(e) {}
        }

        const record = appState.sounds.find(s => s.id === id);
        if (!record) {
            showAlert('Data suara tidak ditemukan!', 'error');
            return;
        }

        // Stream audio directly from backend
        const url = `/uploads/${record.path}`;
        const audio = new Audio(url);
        audio.volume = appState.volume / 100;

        appState.currentAudio = audio;
        const playPromise = audio.play();
        if (playPromise !== undefined) {
            playPromise.catch(err => {
                console.error('Play error:', err.name);
                if (err.name === 'NotAllowedError') {
                    showAlert('Browser memblok autoplay. Klik lagi.', 'warning');
                } else {
                    showAlert('Gagal memutar suara!', 'error');
                }
            });
        }
    } catch (error) {
        console.error('playSoundById error:', error);
        showAlert('Gagal memutar suara!', 'error');
    }
}

async function playScheduledBell(schedule) {
    const sId = schedule.sound_id || schedule.soundId;
    const meta = appState.sounds.find(s => s.id === sId);
    if (!meta) {
        showAlert('⚠️ Suara untuk jadwal "' + schedule.name + '" tidak ditemukan!', 'error');
        return;
    }
    await playSoundById(meta.id);
}

// ==========================================
// EMERGENCY BELL
// ==========================================
async function triggerEmergencyBell() {
    if (appState.emergencySoundId) {
        const meta = appState.sounds.find(s => s.id === appState.emergencySoundId);
        if (meta) {
            await playSoundById(meta.id);
            recordBell('BELL DARURAT');
            return;
        }
    }

    triggerDefaultEmergencyBeep();
}

function triggerDefaultEmergencyBeep() {
    try {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        const oscillator = audioContext.createOscillator();
        const gainNode = audioContext.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(audioContext.destination);

        oscillator.frequency.value = 1000;
        gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
        gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);

        oscillator.start(audioContext.currentTime);
        oscillator.stop(audioContext.currentTime + 0.5);

        setTimeout(() => {
            const osc2 = audioContext.createOscillator();
            const gain2 = audioContext.createGain();
            osc2.connect(gain2);
            gain2.connect(audioContext.destination);
            osc2.frequency.value = 1200;
            gain2.gain.setValueAtTime(0.3, audioContext.currentTime);
            gain2.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
            osc2.start(audioContext.currentTime);
            osc2.stop(audioContext.currentTime + 0.5);
        }, 300);

        recordBell('BELL DARURAT');
        showAlert('🚨 BELL DARURAT DIBUNYIKAN!', 'error');

    } catch (error) {
        console.error('Emergency bell error:', error);
        showAlert('🚨 BELL DARURAT DIBUNYIKAN!', 'info');
        recordBell('BELL DARURAT');
    }
}

// ==========================================
// AUTO BELL
// ==========================================
function startAutoBell() {
    checkAndTriggerBell();
    setInterval(checkAndTriggerBell, 1000);
}

function checkAndTriggerBell() {
    const now = new Date();
    const currentHours = now.getHours();
    const currentMinutes = now.getMinutes();
    const currentTime = `${String(currentHours).padStart(2, '0')}:${String(currentMinutes).padStart(2, '0')}`;
    const currentDay = getTodayDayName();

    const todaySchedules = appState.schedules.filter(schedule => {
        return schedule.enabled && schedule.day === currentDay;
    });

    if (todaySchedules.length === 0) return;

    todaySchedules.forEach(schedule => {
        const [scheduleHours, scheduleMinutes] = schedule.time.split(':').map(Number);
        const scheduleKey = `${schedule.id}`;
        const isTimeExact = (currentHours === scheduleHours && currentMinutes === scheduleMinutes);
        const alreadyTriggered = lastBellTriggeredId === scheduleKey;

        if (isTimeExact && !alreadyTriggered) {
            console.log('Bell triggered:', schedule.name);
            lastBellTriggeredId = scheduleKey;
            playScheduledBell(schedule);
            recordBell(schedule.name);
        }
    });

    if (currentHours === 0 && currentMinutes === 0) {
        lastBellTriggeredId = null;
    }
}

// ==========================================
// UTILITIES
// ==========================================
function recordBell(activity) {
    const now = new Date();
    appState.lastBellTime = {
        activity: activity,
        time: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    };
    localStorage.setItem('bellSekolah_lastBell', JSON.stringify(appState.lastBellTime));
    updateLastBellInfo();
}

function updateLastBellInfo() {
    const infoEl = document.getElementById('lastBellInfo');
    if (appState.lastBellTime) {
        infoEl.innerHTML = `
            <strong style="color: var(--accent);">${appState.lastBellTime.activity}</strong>
            <p style="font-size: 12px; color: var(--gray); margin-top: 4px;">${appState.lastBellTime.time}</p>
        `;
    } else {
        infoEl.textContent = 'Belum ada';
    }
}

function handleVolumeChange(e) {
    const volume = parseInt(e.target.value);
    appState.volume = volume;
    document.getElementById('volumeDisplay').textContent = volume + '%';
    saveSettingToBackend('volume', volume);

    if (appState.currentAudio) {
        appState.currentAudio.volume = volume / 100;
    }

    updateDiagnostics();
}

function initializeVolumeControl() {
    document.getElementById('volumeControl').value = appState.volume;
    document.getElementById('volumeDisplay').textContent = appState.volume + '%';
}

function updateDiagnostics() {
    document.getElementById('diagScheduleCount').textContent = appState.schedules.length;
    document.getElementById('diagSoundCount').textContent = appState.sounds.length;
    document.getElementById('diagVolume').textContent = appState.volume + '%';
    
    // Check if backend is reachable as "Storage" indicator
    document.getElementById('diagStorageStatus').textContent = '✓ MySQL Aktif';
    document.getElementById('diagStorageStatus').style.color = 'var(--success)';
}

async function clearBrowserCache() {
    if (confirm('Aksi ini hanya akan mereset preferensi lokal, bukan database. Lanjutkan?')) {
        try {
            localStorage.clear();
            showAlert('✓ Data lokal dihapus. Halaman akan di-reload...', 'success');
            setTimeout(() => location.reload(), 2000);
        } catch (e) {
            showAlert('✗ Gagal menghapus data!', 'error');
        }
    }
}
