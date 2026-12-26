let selectedAvatarColor = '#5865f2';
let base64AvatarData = '';
let localStream = null;
let screenStream = null;
let peerConnection = null;
let currentRoomId = null;
let voiceUsersListener = null;
let audioCtx = null;
let micGainNode = null;

const firebaseConfig = {
    apiKey: "AIzaSyAY20LAIcPbkR6r4HUjCVctCWYfnDC4svw",
    authDomain: "ds-chat78.firebaseapp.com",
    projectId: "ds-chat78",
    storageBucket: "ds-chat78.appspot.com",
    messagingSenderId: "1071477755850",
    appId: "1:1071477755850:web:ee611a5113d09a8ec584b4"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();
const CREATOR_NICKNAME = 'ze0nly';

let myName = '';
let currentServerContext = 'public';
let currentChannelContext = 'general-chat';
let authModalOverlay, authLoginInput, authPasswordInput, authSubmitBtn;
let publicServerBtn, dmServerBtn, serverChannelsSection, dmChannelsSection;
let chatTitle, hashtag, messagesContainer, messageInput, sendBtn;
let messagesListener = null;

function escapeHtml(str = '') {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getMessagesContainer() {
    return document.getElementById('messagesContainer') || document.getElementById('chatMessages');
}

window.triggerManualAuth = async function () {
    const loginInput = document.getElementById('authLoginInput');
    const passwordInput = document.getElementById('authPasswordInput');
    if (!loginInput || !passwordInput) return;

    const login = loginInput.value.trim();
    const password = passwordInput.value.trim();
    if (!login || !password) {
        alert('Заполните все поля!');
        return;
    }

    try {
        const userRef = db.collection("users").doc(login);
        const userSnap = await userRef.get();

        if (userSnap.exists) {
            const userData = userSnap.data();
            if (userData.password !== password) {
                alert('Неверный пароль!');
                return;
            }
            if (userData.status === 'pending' && login !== CREATOR_NICKNAME) {
                alert('Ошибка доступа: профиль ожидает одобрения администратора!');
                return;
            }
        } else {
            const initialStatus = login === CREATOR_NICKNAME ? 'approved' : 'pending';
            await userRef.set({ username: login, password, status: initialStatus });
            if (initialStatus === 'pending') {
                alert('Регистрация успешна! Ожидайте одобрения от Админа.');
                return;
            }
        }

        localStorage.setItem('chat_active_user', login);
        myName = login;
        const overlay = document.getElementById('authModalOverlay');
        if (overlay) overlay.classList.remove('active');
        initChatAfterAuth();
    } catch (err) {
        console.error("ОШИБКА АВТОРИЗАЦИИ:", err);
    }
};

let deleteTimeout = null;
let deleteInterval = null;

function initiateMessageDelete(messageElement) {
    const panel = document.getElementById('deleteConfirmPanel');
    const numberText = document.getElementById('countdownNumber');
    const circle = document.getElementById('countdownCircle');
    const cancelBtn = document.getElementById('cancelDeleteBtn');
    if (!panel || !numberText || !circle || !cancelBtn) return;

    clearTimeout(deleteTimeout);
    clearInterval(deleteInterval);
    panel.classList.add('active');

    let timeLeft = 5;
    numberText.textContent = timeLeft;
    circle.style.strokeDashoffset = "62.8";

    deleteInterval = setInterval(() => {
        timeLeft--;
        if (timeLeft >= 0) {
            numberText.textContent = timeLeft;
            circle.style.strokeDashoffset = (62.8 * (timeLeft / 5)) + 'px';
        }
    }, 1000);

    deleteTimeout = setTimeout(async () => {
        clearInterval(deleteInterval);
        panel.classList.remove('active');
        try {
            const docId = messageElement.dataset.docId;
            if (docId) {
                await db.collection("messages").doc(docId).delete();
            }
            messageElement.remove();
        } catch (err) {
            console.error(err);
        }
    }, 5000);

    cancelBtn.onclick = () => {
        clearTimeout(deleteTimeout);
        clearInterval(deleteInterval);
        panel.classList.remove('active');
    };
}

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {
        const preloader = document.getElementById('sitePreloader');
        if (preloader) {
            preloader.style.opacity = '0';
            preloader.style.visibility = 'hidden';
            setTimeout(() => preloader.remove(), 500);
        }
    }, 3000);

    authModalOverlay = document.getElementById('authModalOverlay');
    authLoginInput = document.getElementById('authLoginInput');
    authPasswordInput = document.getElementById('authPasswordInput');
    authSubmitBtn = document.getElementById('authSubmitBtn');
    publicServerBtn = document.getElementById('publicServerBtn');
    dmServerBtn = document.getElementById('dmServerBtn');
    serverChannelsSection = document.getElementById('serverChannelsSection');
    dmChannelsSection = document.getElementById('dmChannelsSection');
    chatTitle = document.getElementById('chatTitle');
    hashtag = document.querySelector('.hashtag') || document.getElementById('hashtag');
    messageInput = document.getElementById('messageInput');
    sendBtn = document.getElementById('sendBtn');
    messagesContainer = getMessagesContainer();

    const openSettingsBtn = document.getElementById('openSettingsBtn');
    const settingsSidebar = document.getElementById('settingsSidebar');
    if (openSettingsBtn && settingsSidebar) {
        openSettingsBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            settingsSidebar.classList.toggle('active');
        });
    }

    const goToZonesBtn = document.getElementById('goToZonesBtn');
    const backToMenuBtn = document.getElementById('backToMenuBtn');
    const mainSettingsScreen = document.getElementById('mainSettingsScreen');
    const zoneSettingsScreen = document.getElementById('zoneSettingsScreen');
    const goToAudioBtn = document.getElementById('goToAudioBtn');
    const backToMenuFromAudioBtn = document.getElementById('backToMenuFromAudioBtn');
    const audioSettingsScreen = document.getElementById('audioSettingsScreen');

    const showScreen = (target) => {
        [mainSettingsScreen, zoneSettingsScreen, audioSettingsScreen].forEach((s) => {
            if (s) s.style.setProperty('display', s === target ? 'flex' : 'none', 'important');
        });
    };

    if (goToZonesBtn) goToZonesBtn.addEventListener('click', (e) => { e.stopPropagation(); showScreen(zoneSettingsScreen); });
    if (backToMenuBtn) backToMenuBtn.addEventListener('click', (e) => { e.stopPropagation(); showScreen(mainSettingsScreen); });
    if (goToAudioBtn) goToAudioBtn.addEventListener('click', (e) => { e.stopPropagation(); showScreen(audioSettingsScreen); });
    if (backToMenuFromAudioBtn) backToMenuFromAudioBtn.addEventListener('click', (e) => { e.stopPropagation(); showScreen(mainSettingsScreen); });

    const zoneSelectTrigger = document.getElementById('zoneSelectTrigger');
    const zoneSelectOptions = document.getElementById('zoneSelectOptions');
    let selectedZone = '';
    if (zoneSelectTrigger && zoneSelectOptions) {
        zoneSelectTrigger.addEventListener('click', (e) => {
            e.stopPropagation();
            zoneSelectOptions.classList.toggle('active');
        });
    }
    document.querySelectorAll('.custom-option').forEach((option) => {
        option.addEventListener('click', function (e) {
            e.stopPropagation();
            selectedZone = this.getAttribute('data-value') || '';
            if (zoneSelectTrigger) {
                zoneSelectTrigger.innerHTML = `${escapeHtml(this.textContent)} <span class="select-arrow">▼</span>`;
            }
            if (zoneSelectOptions) zoneSelectOptions.classList.remove('active');
        });
    });

    const applyColorBtn = document.getElementById('applyColorBtn');
    const customColorInput = document.getElementById('customColorInput');
    if (applyColorBtn && customColorInput) {
        applyColorBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (!selectedZone) return alert('Сначала выберите зону!');
            const el = document.getElementById(selectedZone);
            if (el) el.style.setProperty('background-color', customColorInput.value, 'important');
        });
    }

    const bellDropdownPanel = document.getElementById('bellDropdownPanel');
    const notificationBell = document.getElementById('notificationBell');
    if (notificationBell && bellDropdownPanel) {
        notificationBell.addEventListener('click', (e) => {
            e.stopPropagation();
            bellDropdownPanel.classList.toggle('active');
            if (settingsSidebar) settingsSidebar.classList.remove('active');
        });
    }

    document.addEventListener('click', (e) => {
        if (settingsSidebar && !settingsSidebar.contains(e.target) && e.target !== openSettingsBtn) {
            settingsSidebar.classList.remove('active');
        }
        if (zoneSelectOptions && !zoneSelectOptions.contains(e.target) && e.target !== zoneSelectTrigger) {
            zoneSelectOptions.classList.remove('active');
        }
        if (bellDropdownPanel && !bellDropdownPanel.contains(e.target) && e.target !== notificationBell) {
            bellDropdownPanel.classList.remove('active');
        }
    });

    const startScreenBtn = document.getElementById('startScreenBtn');
    const endCallBtn = document.getElementById('endCallBtn');
    const videoCallZone = document.getElementById('videoCallZone');
    if (startScreenBtn) {
        startScreenBtn.onclick = async (e) => { e.stopPropagation(); await startScreenShare(); };
    }
    if (endCallBtn) {
        endCallBtn.onclick = async (e) => {
            e.stopPropagation();
            await hangUpCall();
            if (videoCallZone) videoCallZone.style.display = 'none';
            const textChannel = document.querySelector('[data-channel="general-chat"]');
            if (textChannel) textChannel.click();
        };
    }

    document.querySelectorAll('#serverChannelsList .custom-user-item').forEach((item) => {
        item.onclick = async function (e) {
            e.stopPropagation();
            document.querySelectorAll('#serverChannelsList .custom-user-item').forEach((c) => c.classList.remove('active'));
            this.classList.add('active');

            const channelType = this.getAttribute('data-type');
            const channelName = this.getAttribute('data-channel');
            currentChannelContext = channelName;
            if (chatTitle) chatTitle.textContent = channelName;

            const vZone = document.getElementById('videoCallZone');
            const inputArea = document.querySelector('.input-area');
            if (channelType === 'voice') {
                if (hashtag) hashtag.textContent = '🔊';
                if (vZone) vZone.style.display = 'flex';
                if (inputArea) inputArea.style.display = 'none';
                await startVoiceCall();
            } else {
                if (hashtag) hashtag.textContent = '#';
                if (vZone) vZone.style.display = 'none';
                if (inputArea) inputArea.style.display = 'flex';
                await hangUpCall();
                loadSavedMessages();
            }
        };
    });

    const micVolumeSlider = document.getElementById('micVolumeSlider');
    const micVolValue = document.getElementById('micVolValue');
    const siteVolumeSlider = document.getElementById('siteVolumeSlider');
    const siteVolValue = document.getElementById('siteVolValue');
    const audioProfileSelect = document.getElementById('audioProfileSelect');

    if (micVolumeSlider && micVolValue) {
        micVolumeSlider.oninput = function () {
            const vol = Number(this.value);
            micVolValue.textContent = `${vol}%`;
            if (micGainNode) micGainNode.gain.value = vol / 100;
        };
    }
    if (siteVolumeSlider && siteVolValue) {
        siteVolumeSlider.oninput = function () {
            const vol = Number(this.value);
            siteVolValue.textContent = `${vol}%`;
            const remoteVideo = document.getElementById('remoteVideo');
            const remoteAudio = document.getElementById('remoteAudio');
            const clamped = Math.min(vol / 100, 1);
            if (remoteVideo) remoteVideo.volume = clamped;
            if (remoteAudio) remoteAudio.volume = clamped;
        };
    }
    if (audioProfileSelect) {
        audioProfileSelect.onchange = function () {
            alert('Шумодав изменен на: ' + this.options[this.selectedIndex].text);
        };
    }

    setInterval(() => {
        const pingMsValue = document.getElementById('pingMsValue');
        const pingRadarCircle = document.getElementById('pingRadarCircle');
        const pingStatusText = document.getElementById('pingStatusText');
        const bars = document.querySelectorAll('.ping-bar');
        if (!pingMsValue || !bars.length) return;

        const randomPing = Math.floor(Math.random() * 290) + 10;
        pingMsValue.textContent = `${randomPing}ms`;

        let color = '#23a55a';
        let status = 'Голос подключен';
        if (randomPing > 50 && randomPing <= 100) { color = '#f0b232'; status = 'Связь нестабильна'; }
        else if (randomPing > 100 && randomPing <= 250) { color = '#f57c00'; status = 'Высокая задержка'; }
        else if (randomPing > 250) { color = '#f23f43'; status = 'Плохое подключение'; }

        pingMsValue.style.color = color;
        pingMsValue.style.backgroundColor = `${color}1a`;
        if (pingRadarCircle) {
            pingRadarCircle.style.backgroundColor = color;
            pingRadarCircle.style.boxShadow = `0 0 8px ${color}`;
        }
        if (pingStatusText) {
            pingStatusText.style.color = color;
            pingStatusText.textContent = status;
        }
        bars.forEach((bar) => { bar.style.backgroundColor = color; });
    }, 3000);

    const userAvatarHeader = document.getElementById('userAvatarHeader');
    const userProfileModalOverlay = document.getElementById('userProfileModalOverlay');
    const closeProfileModalBtn = document.getElementById('closeProfileModalBtn');
    const logoutBtn = document.getElementById('logoutBtn');
    const saveProfileChangesBtn = document.getElementById('saveProfileChangesBtn');
    const modalBigAvatarContainer = document.getElementById('modalBigAvatarContainer');
    const avatarFileInput = document.getElementById('avatarFileInput');
    const modalBigAvatarImg = document.getElementById('modalBigAvatarImg');
    const modalBigAvatarText = document.getElementById('modalBigAvatarText');
    const avatarControlsBlock = document.getElementById('avatarControlsBlock');
    const avaZoomSlider = document.getElementById('avaZoomSlider');
    const avaMoveXSlider = document.getElementById('avaMoveXSlider');
    const avaMoveYSlider = document.getElementById('avaMoveYSlider');

    function applyLiveTransform() {
        if (!modalBigAvatarImg) return;
        const z = avaZoomSlider ? avaZoomSlider.value / 100 : 1;
        const x = avaMoveXSlider ? avaMoveXSlider.value : 0;
        const y = avaMoveYSlider ? avaMoveYSlider.value : 0;
        modalBigAvatarImg.style.transform = `scale(${z}) translate(${x}px, ${y}px)`;

        const zTxt = document.getElementById('zoomValText');
        const xTxt = document.getElementById('moveXValText');
        const yTxt = document.getElementById('moveYValText');
        if (zTxt) zTxt.textContent = `${z.toFixed(1)}x`;
        if (xTxt) xTxt.textContent = `${x}px`;
        if (yTxt) yTxt.textContent = `${y}px`;
    }

    if (avaZoomSlider) avaZoomSlider.oninput = applyLiveTransform;
    if (avaMoveXSlider) avaMoveXSlider.oninput = applyLiveTransform;
    if (avaMoveYSlider) avaMoveYSlider.oninput = applyLiveTransform;
    if (modalBigAvatarContainer && avatarFileInput) {
        modalBigAvatarContainer.onclick = (e) => { e.stopPropagation(); avatarFileInput.click(); };
    }

    if (avatarFileInput) {
        avatarFileInput.onchange = function () {
            const file = this.files && this.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (event) => {
                base64AvatarData = event.target.result;
                if (modalBigAvatarText) modalBigAvatarText.style.display = 'none';
                if (modalBigAvatarImg) {
                    modalBigAvatarImg.src = base64AvatarData;
                    modalBigAvatarImg.style.display = 'block';
                }
                if (avatarControlsBlock) avatarControlsBlock.style.display = 'flex';
                applyLiveTransform();
            };
            reader.readAsDataURL(file);
        };
    }

    if (userAvatarHeader && userProfileModalOverlay) {
        userAvatarHeader.onclick = async (e) => {
            e.stopPropagation();
            const profileLoginDisplay = document.getElementById('profileLoginDisplay');
            const profileNicknameInput = document.getElementById('profileNicknameInput');
            if (profileLoginDisplay) profileLoginDisplay.value = myName;

            const userSnap = await db.collection("users").doc(myName).get();
            if (userSnap.exists) {
                const uData = userSnap.data();
                if (profileNicknameInput) profileNicknameInput.value = uData.nickname || "";
                base64AvatarData = uData.avatarBase64 || "";
                if (base64AvatarData) {
                    if (modalBigAvatarText) modalBigAvatarText.style.display = 'none';
                    if (modalBigAvatarImg) {
                        modalBigAvatarImg.src = base64AvatarData;
                        modalBigAvatarImg.style.display = 'block';
                    }
                    if (avatarControlsBlock) avatarControlsBlock.style.display = 'flex';
                    if (avaZoomSlider) avaZoomSlider.value = (uData.scale || 1) * 100;
                    if (avaMoveXSlider) avaMoveXSlider.value = uData.moveX || 0;
                    if (avaMoveYSlider) avaMoveYSlider.value = uData.moveY || 0;
                    applyLiveTransform();
                } else {
                    if (modalBigAvatarText) {
                        modalBigAvatarText.style.display = 'block';
                        modalBigAvatarText.textContent = (uData.nickname || myName).charAt(0).toUpperCase();
                    }
                    if (modalBigAvatarImg) modalBigAvatarImg.style.display = 'none';
                    if (avatarControlsBlock) avatarControlsBlock.style.display = 'none';
                }
            }
            userProfileModalOverlay.style.setProperty('display', 'flex', 'important');
        };
    }

    if (saveProfileChangesBtn) {
        saveProfileChangesBtn.onclick = async (e) => {
            e.stopPropagation();
            const profileNicknameInput = document.getElementById('profileNicknameInput');
            const newNickname = profileNicknameInput ? profileNicknameInput.value.trim() : "";
            const z = avaZoomSlider ? avaZoomSlider.value / 100 : 1;
            const x = avaMoveXSlider ? parseInt(avaMoveXSlider.value, 10) : 0;
            const y = avaMoveYSlider ? parseInt(avaMoveYSlider.value, 10) : 0;

            try {
                await db.collection("users").doc(myName).set(
                    { nickname: newNickname, avatarBase64: base64AvatarData, scale: z, moveX: x, moveY: y },
                    { merge: true }
                );
                alert('Профиль успешно сохранен на сайте!');
                if (userProfileModalOverlay) userProfileModalOverlay.style.setProperty('display', 'none', 'important');
            } catch (err) {
                console.error("Ошибка Firebase сейва:", err);
                alert('Ошибка сохранения!');
            }
        };
    }

    if (closeProfileModalBtn && userProfileModalOverlay) {
        closeProfileModalBtn.onclick = (e) => {
            e.stopPropagation();
            userProfileModalOverlay.style.setProperty('display', 'none', 'important');
        };
    }
    if (logoutBtn) {
        logoutBtn.onclick = (e) => {
            e.stopPropagation();
            localStorage.removeItem('chat_active_user');
            window.location.reload();
        };
    }
    if (userProfileModalOverlay) {
        userProfileModalOverlay.onclick = (e) => {
            if (e.target === userProfileModalOverlay) {
                userProfileModalOverlay.style.setProperty('display', 'none', 'important');
            }
        };
    }

    if (sendBtn) sendBtn.addEventListener('click', handleSendMessage);
    if (messageInput) {
        messageInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') handleSendMessage();
        });
    }

    if (publicServerBtn) {
        publicServerBtn.addEventListener('click', () => {
            document.querySelectorAll('.guild-icon').forEach((g) => g.classList.remove('active'));
            publicServerBtn.classList.add('active');
            currentServerContext = 'public';
            currentChannelContext = 'general-chat';
            if (chatTitle) chatTitle.textContent = 'general-chat';
            if (hashtag) hashtag.textContent = '#';
            if (videoCallZone) videoCallZone.style.display = 'none';
            const inputArea = document.querySelector('.input-area');
            if (inputArea) inputArea.style.display = 'flex';
            if (dmChannelsSection) dmChannelsSection.style.display = 'none';
            if (serverChannelsSection) serverChannelsSection.style.display = 'block';
            loadSavedMessages();
        });
    }

    if (dmServerBtn) {
        dmServerBtn.addEventListener('click', () => {
            document.querySelectorAll('.guild-icon').forEach((g) => g.classList.remove('active'));
            dmServerBtn.classList.add('active');
            if (serverChannelsSection) serverChannelsSection.style.display = 'none';
            if (dmChannelsSection) dmChannelsSection.style.display = 'block';
        });
    }

    checkUserSession();
});

function initChatAfterAuth() {
    db.collection("users").doc(myName).onSnapshot((docSnap) => {
        if (!docSnap.exists) return;
        const userData = docSnap.data();
        const displayName = userData.nickname || myName;
        const topName = document.getElementById('topUserName');
        if (topName) topName.textContent = displayName;

        const topAvatar = document.getElementById('userAvatarHeader');
        if (topAvatar) {
            if (userData.avatarBase64) {
                const img = document.createElement('img');
                img.src = userData.avatarBase64;
                img.alt = displayName;
                img.style.cssText = `position:absolute;width:100%;height:100%;object-fit:cover;transform-origin:center center;transform:scale(${userData.scale || 1}) translate(${userData.moveX || 0}px,${userData.moveY || 0}px);`;
                topAvatar.replaceChildren(img);
            } else {
                topAvatar.replaceChildren();
                topAvatar.textContent = displayName.charAt(0).toUpperCase();
                topAvatar.style.setProperty('background-color', '#5865f2', 'important');
            }
        }
    });

    if (publicServerBtn) publicServerBtn.click();

    if (myName === CREATOR_NICKNAME) {
        db.collection("users").where("status", "==", "pending").onSnapshot((snapshot) => {
            const bellPanel = document.getElementById('bellDropdownPanel');
            if (!bellPanel) return;
            bellPanel.innerHTML = '<h4 style="font-size: 15px; font-weight: 600; color: #fff; text-align: center; padding: 10px 0; margin: 0; border-bottom: 1px solid #3f4147;">Запросы на вход</h4>';
            if (snapshot.empty) {
                bellPanel.insertAdjacentHTML('beforeend', '<div style="color: #949ba4; font-size: 13px; text-align: center; padding: 20px 0;">Новых запросов нет</div>');
                return;
            }
            snapshot.forEach((docSnap) => {
                const userData = docSnap.data();
                const userRow = document.createElement('div');
                userRow.style.cssText = "display:flex;flex-direction:column;gap:6px;padding:10px 0;border-bottom:1px solid #3f4147;";
                userRow.innerHTML = `<div style="font-size:13px;color:#fff;font-weight:bold;">Юзер: <span style="color:#5865f2;">${escapeHtml(userData.username)}</span></div><div style="display:flex;gap:8px;"><button class="approve-btn" style="flex:1;background:#23a55a;color:#fff;border:none;padding:4px;border-radius:4px;font-size:12px;font-weight:bold;cursor:pointer;">Одобрить</button><button class="reject-btn" style="flex:1;background:#f23f43;color:#fff;border:none;padding:4px;border-radius:4px;font-size:12px;font-weight:bold;cursor:pointer;">Бан</button></div>`;
                userRow.querySelector('.approve-btn').onclick = async (e) => {
                    e.stopPropagation();
                    await db.collection("users").doc(userData.username).update({ status: 'approved' });
                };
                userRow.querySelector('.reject-btn').onclick = async (e) => {
                    e.stopPropagation();
                    await db.collection("users").doc(userData.username).delete();
                };
                bellPanel.appendChild(userRow);
            });
        });
    }

    listenVoiceParticipants();
}

function loadSavedMessages() {
    const realContainer = getMessagesContainer();
    if (!realContainer) return;
    realContainer.innerHTML = '';
    if (messagesListener) {
        messagesListener();
        messagesListener = null;
    }
    messagesListener = db.collection("messages")
        .where("server", "==", currentServerContext)
        .where("channel", "==", currentChannelContext)
        .orderBy("timestamp", "asc")
        .onSnapshot((snapshot) => {
            realContainer.innerHTML = '';
            snapshot.forEach((docSnap) => {
                const msg = docSnap.data();
                if (msg.author && msg.text) {
                    appendMessage(msg.author, msg.text, docSnap.id);
                }
            });
        });
}

async function handleSendMessage() {
    if (!messageInput) return;
    const text = messageInput.value.trim();
    if (!text) return;
    try {
        await db.collection("messages").add({
            server: currentServerContext,
            channel: currentChannelContext,
            author: myName,
            text,
            timestamp: firebase.firestore.FieldValue.serverTimestamp()
        });
        messageInput.value = '';
    } catch (err) {
        console.error(err);
    }
}

function appendMessage(author, text, docId = '') {
    const realMessagesArea = getMessagesContainer();
    if (!realMessagesArea) return;

    const messageElement = document.createElement('div');
    messageElement.className = 'message-item message';
    if (docId) messageElement.dataset.docId = docId;

    const uniqueAvaId = 'msgAva_' + Math.random().toString(36).slice(2, 11);
    messageElement.innerHTML = `
        <div class="message-content" style="display:flex;align-items:flex-start;gap:12px;">
            <div id="${uniqueAvaId}" class="user-avatar-header" style="width:32px;height:32px;border-radius:50%;background:#5865f2;display:flex;align-items:center;justify-content:center;font-weight:bold;color:#fff;font-size:14px;flex-shrink:0;position:relative;overflow:hidden;">${escapeHtml(author.charAt(0).toUpperCase())}</div>
            <div>
                <div class="message-author" style="font-size:14px;font-weight:600;color:#fff;margin-bottom:2px;">${escapeHtml(author)}</div>
                <div class="message-text" style="font-size:15px;color:#dbdee1;">${escapeHtml(text)}</div>
            </div>
        </div>
        <div class="message-hover-actions">
            <button class="action-btn hover-edit-btn" title="Редактировать сообщение"><span>✏️</span></button>
            <button class="action-btn hover-delete-trigger-btn" title="Удалить"><span>🗑️</span></button>
            <div class="action-dropdown-wrapper">
                <button class="action-btn hover-more-btn" title="Ещё"><span>&lt;</span></button>
                <div class="hover-submenu"><button class="submenu-item-btn">Добавить в друзья</button></div>
            </div>
        </div>
    `;

    db.collection("users").doc(author).get().then((uSnap) => {
        if (!uSnap.exists) return;
        const uData = uSnap.data();
        const targetAvaBox = document.getElementById(uniqueAvaId);
        if (!targetAvaBox) return;
        const authorNameEl = messageElement.querySelector('.message-author');
        if (authorNameEl && uData.nickname) authorNameEl.textContent = uData.nickname;
        if (uData.avatarBase64) {
            const img = document.createElement('img');
            img.src = uData.avatarBase64;
            img.alt = uData.nickname || author;
            img.style.cssText = `position:absolute;width:100%;height:100%;object-fit:cover;transform-origin:center center;transform:scale(${uData.scale || 1}) translate(${uData.moveX || 0}px,${uData.moveY || 0}px);`;
            targetAvaBox.replaceChildren(img);
        } else if (uData.nickname) {
            targetAvaBox.textContent = uData.nickname.charAt(0).toUpperCase();
        }
    }).catch((e) => console.error(e));

    const timerDeleteBtn = messageElement.querySelector('.hover-delete-trigger-btn');
    if (timerDeleteBtn) {
        timerDeleteBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            initiateMessageDelete(messageElement);
        });
    }

    const addFriendBtn = messageElement.querySelector('.submenu-item-btn');
    if (addFriendBtn) {
        addFriendBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            alert('Заявка отправлена!');
        });
    }

    const editBtn = messageElement.querySelector('.hover-edit-btn');
    if (editBtn) {
        editBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            const textSpan = messageElement.querySelector('.message-text');
            if (!textSpan || messageElement.classList.contains('editing')) return;
            messageElement.classList.add('editing');
            const originalText = textSpan.textContent;

            textSpan.innerHTML = `<div style="display:inline-flex;gap:8px;align-items:center;width:100%;margin-top:4px;"><input type="text" class="edit-input" value="${escapeHtml(originalText)}" style="flex:1;background:#383a40;border:none;outline:none;color:#fff;padding:6px;border-radius:4px;"><button class="s-btn" style="background:#23a55a;color:#fff;border:none;padding:6px;border-radius:4px;cursor:pointer;">Ок</button><button class="c-btn" style="background:transparent;color:#fff;border:none;cursor:pointer;">Х</button></div>`;

            const sBtn = textSpan.querySelector('.s-btn');
            const cBtn = textSpan.querySelector('.c-btn');
            const inp = textSpan.querySelector('.edit-input');

            sBtn.addEventListener('click', async (evt) => {
                evt.stopPropagation();
                const nt = inp.value.trim();
                if (!nt) return;
                try {
                    if (messageElement.dataset.docId) {
                        await db.collection("messages").doc(messageElement.dataset.docId).update({ text: nt });
                    }
                    textSpan.textContent = nt;
                    messageElement.classList.remove('editing');
                } catch (err) {
                    console.error(err);
                }
            });

            cBtn.addEventListener('click', (evt) => {
                evt.stopPropagation();
                textSpan.textContent = originalText;
                messageElement.classList.remove('editing');
            });
        });
    }

    realMessagesArea.appendChild(messageElement);
    realMessagesArea.scrollTop = realMessagesArea.scrollHeight;
}

async function startVoiceCall() {
    const inlineConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
    const roomRef = db.collection('calls').doc(`${currentServerContext}_${currentChannelContext}`);
    try {
        await roomRef.collection('participants').doc(myName).set({ username: myName, isStreaming: false }, { merge: true });

        if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
            try {
                localStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
                peerConnection = new RTCPeerConnection(inlineConfig);
                localStream.getTracks().forEach((track) => peerConnection.addTrack(track, localStream));
            } catch (mediaErr) {
                console.warn('Вход без микрофона:', mediaErr);
            }
        }
        if (!peerConnection) peerConnection = new RTCPeerConnection(inlineConfig);

        peerConnection.ontrack = (event) => {
            const remoteAudio = document.getElementById('remoteAudio');
            const remoteVideo = document.getElementById('remoteVideo');
            if (event.streams && event.streams[0]) {
                if (remoteAudio) remoteAudio.srcObject = event.streams[0];
                if (remoteVideo) remoteVideo.srcObject = event.streams[0];
            }
        };

        const roomSnapshot = await roomRef.get();
        if (!roomSnapshot.exists || !roomSnapshot.data().offer) {
            const callerCandidatesCollection = roomRef.collection('callerCandidates');
            peerConnection.onicecandidate = (event) => {
                if (event.candidate) callerCandidatesCollection.add(event.candidate.toJSON());
            };
            const offerDescription = await peerConnection.createOffer();
            await peerConnection.setLocalDescription(offerDescription);
            await roomRef.set({ offer: { sdp: offerDescription.sdp, type: offerDescription.type, host: myName } }, { merge: true });

            roomRef.onSnapshot((snapshot) => {
                const data = snapshot.data();
                if (peerConnection && !peerConnection.currentRemoteDescription && data && data.answer) {
                    peerConnection.setRemoteDescription(new RTCSessionDescription(data.answer));
                }
            });
            roomRef.collection('calleeCandidates').onSnapshot((snapshot) => {
                snapshot.docChanges().forEach((change) => {
                    if (peerConnection && change.type === 'added') {
                        peerConnection.addIceCandidate(new RTCIceCandidate(change.doc.data()));
                    }
                });
            });
        } else {
            const data = roomSnapshot.data();
            const calleeCandidatesCollection = roomRef.collection('calleeCandidates');
            peerConnection.onicecandidate = (event) => {
                if (event.candidate) calleeCandidatesCollection.add(event.candidate.toJSON());
            };
            await peerConnection.setRemoteDescription(new RTCSessionDescription(data.offer));
            const answerDescription = await peerConnection.createAnswer();
            await peerConnection.setLocalDescription(answerDescription);
            await roomRef.update({ answer: { type: answerDescription.type, sdp: answerDescription.sdp } });

            roomRef.collection('callerCandidates').onSnapshot((snapshot) => {
                snapshot.docChanges().forEach((change) => {
                    if (peerConnection && change.type === 'added') {
                        peerConnection.addIceCandidate(new RTCIceCandidate(change.doc.data()));
                    }
                });
            });
        }
    } catch (err) {
        console.error('Ошибка WebRTC:', err);
    }
}

async function startScreenShare() {
    try {
        const inlineConfig = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };
        if (!peerConnection) peerConnection = new RTCPeerConnection(inlineConfig);

        screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
        const screenTrack = screenStream.getVideoTracks();
        const remoteVideo = document.getElementById('remoteVideo');
        if (remoteVideo) {
            remoteVideo.srcObject = screenStream;
            remoteVideo.style.display = 'block';
            remoteVideo.muted = true;
        }

        const roomRef = db.collection('calls').doc(`${currentServerContext}_${currentChannelContext}`);
        await roomRef.collection('participants').doc(myName).update({ isStreaming: true });

        const senders = peerConnection.getSenders();
        const sender = senders.find((s) => s.track && s.track.kind === 'video');
        if (sender && screenTrack.length > 0) {
            sender.replaceTrack(screenTrack[0]);
        } else if (screenTrack.length > 0) {
            peerConnection.addTrack(screenTrack[0], screenStream);
        }

        if (screenTrack.length > 0) {
            screenTrack[0].onended = async () => {
                if (remoteVideo) remoteVideo.style.display = 'none';
                await roomRef.collection('participants').doc(myName).update({ isStreaming: false });
            };
        }
    } catch (err) {
        console.error('Ошибка экрана:', err);
    }
}

function listenVoiceParticipants() {
    if (voiceUsersListener) {
        voiceUsersListener();
        voiceUsersListener = null;
    }
    const roomRef = db.collection('calls').doc(`${currentServerContext}_voice-room`);
    voiceUsersListener = roomRef.collection('participants').onSnapshot((snapshot) => {
        let listContainer = document.getElementById('voiceUsersSubList');
        if (!listContainer) {
            const voiceChannelEl = document.querySelector('[data-channel="voice-room"]');
            if (!voiceChannelEl) return;
            listContainer = document.createElement('div');
            listContainer.id = 'voiceUsersSubList';
            listContainer.style.cssText = "display:flex;flex-direction:column;gap:4px;padding-left:32px;margin-top:4px;margin-bottom:8px;";
            voiceChannelEl.parentNode.insertBefore(listContainer, voiceChannelEl.nextSibling);
        }
        listContainer.innerHTML = '';

        const gridContainer = document.getElementById('voiceGridContainer');
        if (gridContainer) gridContainer.innerHTML = '';

        const participants = [];
        snapshot.forEach((docSnap) => participants.push(docSnap.data()));

        participants.forEach((p) => {
            const row = document.createElement('div');
            row.style.cssText = "font-size:12px;color:#dbdee1;";
            row.textContent = p.username + (p.isStreaming ? ' (экран)' : '');
            listContainer.appendChild(row);

            if (!gridContainer) return;
            const userTile = document.createElement('div');
            userTile.id = `tile_${p.username}`;

            if (p.isStreaming) {
                userTile.style.cssText = "width:100%;height:100%;position:relative;display:flex;align-items:center;justify-content:center;background:#1e1f22;border-radius:8px;overflow:hidden;";
                userTile.innerHTML = `<div style="position:absolute;bottom:12px;left:12px;background:rgba(0,0,0,0.6);color:#fff;font-size:12px;padding:4px 8px;border-radius:4px;z-index:10;">${escapeHtml(p.username)}</div><video autoplay playsinline style="width:100%;height:100%;object-fit:contain;" id="video_${escapeHtml(p.username)}"></video>`;
            } else {
                userTile.style.cssText = "background:#2b2d31;border-radius:8px;display:flex;align-items:center;justify-content:center;position:relative;aspect-ratio:16/9;min-width:240px;border:2px solid #1e1f22;";
                userTile.innerHTML = `<div style="position:absolute;bottom:12px;left:12px;background:rgba(0,0,0,0.6);color:#fff;font-size:12px;padding:4px 8px;border-radius:4px;">${escapeHtml(p.username)}</div><div id="avatarBox_${escapeHtml(p.username)}" style="width:60px;height:60px;border-radius:50%;background:#5865f2;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:bold;color:#fff;">${escapeHtml(p.username.charAt(0).toUpperCase())}</div>`;
            }

            gridContainer.appendChild(userTile);

            if (p.isStreaming && p.username !== myName) {
                const tileVideo = document.getElementById(`video_${p.username}`);
                const remoteVid = document.getElementById('remoteVideo');
                if (tileVideo && remoteVid && remoteVid.srcObject) {
                    tileVideo.srcObject = remoteVid.srcObject;
                }
            }
        });
    });

    monitorVoiceVolume();
}

function monitorVoiceVolume() {
    if (!localStream) return;
    try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        const source = audioCtx.createMediaStreamSource(localStream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        function checkVolume() {
            if (!localStream) return;
            analyser.getByteFrequencyData(dataArray);
            const average = dataArray.reduce((acc, v) => acc + v, 0) / dataArray.length;
            const tile = document.getElementById(`tile_${myName}`);
            const avBox = document.getElementById(`avatarBox_${myName}`);
            const active = average > 12;
            if (tile) {
                tile.style.borderColor = active ? "#23a55a" : "#1e1f22";
                tile.style.boxShadow = active ? "0 0 12px #23a55a" : "none";
            }
            if (avBox) {
                avBox.style.borderColor = active ? "#23a55a" : "transparent";
                avBox.style.boxShadow = active ? "0 0 8px #23a55a" : "none";
            }
            requestAnimationFrame(checkVolume);
        }
        checkVolume();
    } catch (e) {
        console.warn("Шумомер:", e);
    }
}

async function hangUpCall() {
    if (localStream) { localStream.getTracks().forEach((t) => t.stop()); localStream = null; }
    if (screenStream) { screenStream.getTracks().forEach((t) => t.stop()); screenStream = null; }
    if (peerConnection) { peerConnection.close(); peerConnection = null; }
    if (audioCtx) { audioCtx.close(); audioCtx = null; micGainNode = null; }

    const remoteVideo = document.getElementById('remoteVideo');
    if (remoteVideo) remoteVideo.srcObject = null;

    if (currentServerContext && currentChannelContext && myName) {
        const roomRef = db.collection('calls').doc(`${currentServerContext}_${currentChannelContext}`);
        try {
            await roomRef.collection('participants').doc(myName).delete();
            const partsSnap = await roomRef.collection('participants').get();
            if (partsSnap.empty) {
                const callers = await roomRef.collection('callerCandidates').get();
                await Promise.all(callers.docs.map((d) => d.ref.delete()));
                const callees = await roomRef.collection('calleeCandidates').get();
                await Promise.all(callees.docs.map((d) => d.ref.delete()));
                await roomRef.delete();
            }
        } catch (err) {
            console.error(err);
        }
    }
    listenVoiceParticipants();
}

function checkUserSession() {
    const savedUser = localStorage.getItem('chat_active_user');
    if (!savedUser) {
        if (authModalOverlay) authModalOverlay.classList.add('active');
        return;
    }
    db.collection("users").doc(savedUser).get().then((userSnap) => {
        if (userSnap.exists && userSnap.data().status === 'approved') {
            myName = savedUser;
            db.collection('calls').doc('public_voice-room').collection('participants').doc(myName).delete().catch(() => {});
            if (authModalOverlay) authModalOverlay.classList.remove('active');
            initChatAfterAuth();
        } else {
            localStorage.removeItem('chat_active_user');
            if (authModalOverlay) authModalOverlay.classList.add('active');
        }
    }).catch((e) => {
        console.error(e);
        if (authModalOverlay) authModalOverlay.classList.add('active');
    });
}

window.addEventListener('beforeunload', () => {
    if (myName && currentServerContext && currentChannelContext) {
        db.collection('calls').doc(`${currentServerContext}_${currentChannelContext}`).collection('participants').doc(myName).delete().catch(() => {});
    }
});
