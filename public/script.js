// ===== ГЛОБАЛЬНЫЕ ПЕРЕМЕННЫЕ =====
let currentVideoId = null;
let selectedFile = null;

// Уникальный ID посетителя для лайков/дизлайков
function getVisitorId() {
    let id = localStorage.getItem('metube_visitor_id');
    if (!id) {
        id = 'visitor_' + Math.random().toString(36).substr(2, 16) + Date.now().toString(36);
        localStorage.setItem('metube_visitor_id', id);
    }
    return id;
}

const VISITOR_ID = getVisitorId();

// ===== ИНИЦИАЛИЗАЦИЯ =====
document.addEventListener('DOMContentLoaded', () => {
    loadVideos();
    setupDragAndDrop();

    // Обработка кнопки "назад" в браузере
    window.addEventListener('popstate', (e) => {
        if (e.state && e.state.page === 'watch') {
            openVideo(e.state.videoId, true);
        } else {
            goHome(true);
        }
    });
});

// ===== ЗАГРУЗКА ВИДЕО =====
async function loadVideos() {
    const grid = document.getElementById('videoGrid');
    const emptyState = document.getElementById('emptyState');

    grid.innerHTML = '<div class="loading"><div class="spinner"></div><p>Загрузка видео...</p></div>';

    try {
        const res = await fetch('/api/videos');
        const videos = await res.json();

        if (videos.length === 0) {
            grid.innerHTML = '';
            emptyState.style.display = 'block';
            return;
        }

        emptyState.style.display = 'none';
        grid.innerHTML = videos.map(video => createVideoCard(video)).join('');
    } catch (err) {
        grid.innerHTML = '<div class="loading"><p>Ошибка загрузки видео</p></div>';
        console.error(err);
    }
}

function createVideoCard(video) {
    const date = formatDate(video.createdAt);
    return `
        <div class="video-card" onclick="openVideo('${video.id}')">
            <div class="video-thumbnail">
                <video src="/uploads/${video.filename}" preload="metadata" muted></video>
                <div class="play-overlay">
                    <div class="play-overlay-icon">▶</div>
                </div>
            </div>
            <div class="video-card-info">
                <div class="video-card-title">${escapeHtml(video.title)}</div>
                <div class="video-card-meta">
                    <div class="video-card-author">${escapeHtml(video.author)}</div>
                    <div class="video-card-stats">
                        <span>👁 ${formatNumber(video.views || 0)}</span>
                        <span>👍 ${formatNumber(video.likes || 0)}</span>
                        <span>💬 ${(video.comments || []).length}</span>
                        <span>• ${date}</span>
                    </div>
                </div>
            </div>
        </div>
    `;
}

// ===== ПРОСМОТР ВИДЕО =====
async function openVideo(id, fromPopstate = false) {
    try {
        const res = await fetch(`/api/videos/${id}`);
        if (!res.ok) throw new Error('Видео не найдено');
        const video = await res.json();

        currentVideoId = id;

        document.getElementById('homePage').style.display = 'none';
        document.getElementById('watchPage').style.display = 'block';

        const player = document.getElementById('videoPlayer');
        player.src = `/uploads/${video.filename}`;

        document.getElementById('videoTitle').textContent = video.title;
        document.getElementById('videoAuthor').textContent = video.author;
        document.getElementById('videoViews').textContent = formatNumber(video.views || 0);
        document.getElementById('videoDate').textContent = formatDate(video.createdAt);
        document.getElementById('videoDescription').textContent = video.description || 'Описание отсутствует';
        document.getElementById('likeCount').textContent = formatNumber(video.likes || 0);
        document.getElementById('dislikeCount').textContent = formatNumber(video.dislikes || 0);

        // Проверяем лайки/дизлайки текущего пользователя
        const likeBtn = document.getElementById('likeBtn');
        const dislikeBtn = document.getElementById('dislikeBtn');
        likeBtn.classList.remove('active-like');
        dislikeBtn.classList.remove('active-dislike');

        if (video.likedBy && video.likedBy.includes(VISITOR_ID)) {
            likeBtn.classList.add('active-like');
        }
        if (video.dislikedBy && video.dislikedBy.includes(VISITOR_ID)) {
            dislikeBtn.classList.add('active-dislike');
        }

        // Загружаем комментарии
        renderComments(video.comments || []);

        // Добавляем кнопку назад
        const watchContainer = document.querySelector('.watch-container');
        if (!document.querySelector('.back-btn')) {
            const backBtn = document.createElement('button');
            backBtn.className = 'back-btn';
            backBtn.innerHTML = '← Назад';
            backBtn.onclick = () => goHome();
            watchContainer.insertBefore(backBtn, watchContainer.firstChild);
        }

        // Обновляем URL
        if (!fromPopstate) {
            history.pushState({ page: 'watch', videoId: id }, '', `#watch=${id}`);
        }

        window.scrollTo(0, 0);
    } catch (err) {
        showNotification('Ошибка: ' + err.message, 'error');
    }
}

function goHome(fromPopstate = false) {
    document.getElementById('homePage').style.display = 'block';
    document.getElementById('watchPage').style.display = 'none';
    currentVideoId = null;

    const player = document.getElementById('videoPlayer');
    player.pause();
    player.src = '';

    loadVideos();

    if (!fromPopstate) {
        history.pushState({ page: 'home' }, '', '#');
    }
}

// ===== ЛАЙКИ/ДИЗЛАЙКИ =====
async function likeVideo() {
    if (!currentVideoId) return;

    try {
        const res = await fetch(`/api/videos/${currentVideoId}/like`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ visitorId: VISITOR_ID })
        });
        const data = await res.json();

        document.getElementById('likeCount').textContent = formatNumber(data.likes);
        document.getElementById('dislikeCount').textContent = formatNumber(data.dislikes);

        const likeBtn = document.getElementById('likeBtn');
        const dislikeBtn = document.getElementById('dislikeBtn');

        likeBtn.classList.toggle('active-like');
        dislikeBtn.classList.remove('active-dislike');
    } catch (err) {
        showNotification('Ошибка', 'error');
    }
}

async function dislikeVideo() {
    if (!currentVideoId) return;

    try {
        const res = await fetch(`/api/videos/${currentVideoId}/dislike`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ visitorId: VISITOR_ID })
        });
        const data = await res.json();

        document.getElementById('likeCount').textContent = formatNumber(data.likes);
        document.getElementById('dislikeCount').textContent = formatNumber(data.dislikes);

        const likeBtn = document.getElementById('likeBtn');
        const dislikeBtn = document.getElementById('dislikeBtn');

        dislikeBtn.classList.toggle('active-dislike');
        likeBtn.classList.remove('active-like');
    } catch (err) {
        showNotification('Ошибка', 'error');
    }
}

// ===== КОММЕНТАРИИ =====
function renderComments(comments) {
    const list = document.getElementById('commentsList');
    const countEl = document.getElementById('commentCount');

    countEl.textContent = comments.length;

    if (comments.length === 0) {
        list.innerHTML = '<div class="no-comments">Пока нет комментариев. Будьте первым!</div>';
        return;
    }

    // Новые комментарии сверху
    const sorted = [...comments].reverse();

    list.innerHTML = sorted.map(c => {
        const initial = c.nickname.charAt(0).toUpperCase();
        const colors = ['#ff0033', '#3ea6ff', '#4caf50', '#ff9800', '#9c27b0', '#00bcd4', '#e91e63', '#673ab7'];
        const color = colors[c.nickname.length % colors.length];

        return `
            <div class="comment-item">
                <div class="comment-avatar" style="background:${color}">${initial}</div>
                <div class="comment-body">
                    <div class="comment-header">
                        <span class="comment-nickname">${escapeHtml(c.nickname)}</span>
                        <span class="comment-date">${formatDate(c.createdAt)}</span>
                    </div>
                    <div class="comment-text">${escapeHtml(c.text)}</div>
                </div>
            </div>
        `;
    }).join('');
}

async function submitComment() {
    if (!currentVideoId) return;

    const nicknameInput = document.getElementById('commentNickname');
    const textInput = document.getElementById('commentText');

    const nickname = nicknameInput.value.trim();
    const text = textInput.value.trim();

    if (!text) {
        showNotification('Напишите комментарий', 'error');
        return;
    }

    try {
        const res = await fetch(`/api/videos/${currentVideoId}/comment`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ nickname, text })
        });

        if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error);
        }

        // Перезагружаем видео для обновления комментариев
        const videoRes = await fetch(`/api/videos/${currentVideoId}`);
        const video = await videoRes.json();
        renderComments(video.comments || []);

        textInput.value = '';
        showNotification('Комментарий добавлен!', 'success');
    } catch (err) {
        showNotification('Ошибка: ' + err.message, 'error');
    }
}

// ===== ПОИСК =====
async function searchVideos() {
    const query = document.getElementById('searchInput').value.trim();

    if (!query) {
        goHome();
        return;
    }

    // Переключаемся на главную если на странице просмотра
    document.getElementById('homePage').style.display = 'block';
    document.getElementById('watchPage').style.display = 'none';

    const grid = document.getElementById('videoGrid');
    const emptyState = document.getElementById('emptyState');

    grid.innerHTML = '<div class="loading"><div class="spinner"></div><p>Поиск...</p></div>';
    emptyState.style.display = 'none';

    try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}`);
        const videos = await res.json();

        const sectionTitle = document.querySelector('.section-title');
        sectionTitle.textContent = `🔍 Результаты поиска: "${query}"`;

        if (videos.length === 0) {
            grid.innerHTML = '<div class="loading"><p>Ничего не найдено</p></div>';
            return;
        }

        grid.innerHTML = videos.map(video => createVideoCard(video)).join('');
    } catch (err) {
        grid.innerHTML = '<div class="loading"><p>Ошибка поиска</p></div>';
    }
}

// ===== ЗАГРУЗКА ВИДЕО =====
function openUploadModal() {
    document.getElementById('uploadModal').style.display = 'flex';
    document.body.style.overflow = 'hidden';
}

function closeUploadModal() {
    document.getElementById('uploadModal').style.display = 'none';
    document.body.style.overflow = '';
    resetUploadForm();
}

function resetUploadForm() {
    document.getElementById('videoFile').value = '';
    document.getElementById('uploadTitle').value = '';
    document.getElementById('uploadDescription').value = '';
    document.getElementById('uploadAuthor').value = '';
    document.getElementById('uploadProgress').style.display = 'none';
    document.getElementById('progressFill').style.width = '0%';
    document.getElementById('fileSelected').style.display = 'none';
    document.getElementById('dropZone').style.display = 'block';
    document.getElementById('submitBtn').disabled = false;
    selectedFile = null;
}

function onFileSelected(input) {
    if (input.files && input.files[0]) {
        selectedFile = input.files[0];
        showFileSelected(selectedFile.name);
    }
}

function showFileSelected(name) {
    document.getElementById('dropZone').style.display = 'none';
    document.getElementById('fileSelected').style.display = 'flex';
    document.getElementById('fileName').textContent = `✅ ${name}`;
}

function removeFile() {
    selectedFile = null;
    document.getElementById('videoFile').value = '';
    document.getElementById('fileSelected').style.display = 'none';
    document.getElementById('dropZone').style.display = 'block';
}

function setupDragAndDrop() {
    const dropZone = document.getElementById('dropZone');

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('drag-over');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');

        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
            const file = e.dataTransfer.files[0];
            if (file.type.startsWith('video/')) {
                selectedFile = file;
                showFileSelected(file.name);
            } else {
                showNotification('Пожалуйста, выберите видеофайл', 'error');
            }
        }
    });

    // Закрытие модалки по клику на оверлей
    document.getElementById('uploadModal').addEventListener('click', (e) => {
        if (e.target === document.getElementById('uploadModal')) {
            closeUploadModal();
        }
    });
}

async function uploadVideo() {
    const title = document.getElementById('uploadTitle').value.trim();
    const description = document.getElementById('uploadDescription').value.trim();
    const author = document.getElementById('uploadAuthor').value.trim();

    if (!selectedFile) {
        showNotification('Выберите видеофайл', 'error');
        return;
    }

    if (!title) {
        showNotification('Введите название видео', 'error');
        return;
    }

    const formData = new FormData();
    formData.append('video', selectedFile);
    formData.append('title', title);
    formData.append('description', description);
    formData.append('author', author);

    const submitBtn = document.getElementById('submitBtn');
    submitBtn.disabled = true;
    submitBtn.textContent = '⏳ Загрузка...';

    const progressDiv = document.getElementById('uploadProgress');
    progressDiv.style.display = 'block';

    try {
        const xhr = new XMLHttpRequest();

        xhr.upload.addEventListener('progress', (e) => {
            if (e.lengthComputable) {
                const percent = Math.round((e.loaded / e.total) * 100);
                document.getElementById('progressFill').style.width = percent + '%';
                document.getElementById('progressText').textContent = percent + '%';
            }
        });

        const result = await new Promise((resolve, reject) => {
            xhr.onload = () => {
                if (xhr.status === 200) {
                    resolve(JSON.parse(xhr.responseText));
                } else {
                    try {
                        const err = JSON.parse(xhr.responseText);
                        reject(new Error(err.error));
                    } catch {
                        reject(new Error('Ошибка загрузки'));
                    }
                }
            };
            xhr.onerror = () => reject(new Error('Ошибка сети'));

            xhr.open('POST', '/api/upload');
            xhr.send(formData);
        });

        showNotification('🎉 Видео успешно загружено!', 'success');
        closeUploadModal();
        loadVideos();

    } catch (err) {
        showNotification('Ошибка: ' + err.message, 'error');
        submitBtn.disabled = false;
        submitBtn.textContent = '🚀 Опубликовать видео';
    }
}

// ===== УТИЛИТЫ =====
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function formatDate(dateStr) {
    const date = new Date(dateStr);
    const now = new Date();
    const diff = now - date;

    const seconds = Math.floor(diff / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);
    const months = Math.floor(days / 30);
    const years = Math.floor(days / 365);

    if (seconds < 60) return 'только что';
    if (minutes < 60) return `${minutes} мин. назад`;
    if (hours < 24) return `${hours} ч. назад`;
    if (days < 30) return `${days} дн. назад`;
    if (months < 12) return `${months} мес. назад`;
    return `${years} г. назад`;
}

function formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
}

function showNotification(message, type = 'info') {
    const container = document.getElementById('notifications');
    const notif = document.createElement('div');
    notif.className = `notification ${type}`;
    notif.textContent = message;
    container.appendChild(notif);

    setTimeout(() => {
        notif.remove();
    }, 3000);
}
