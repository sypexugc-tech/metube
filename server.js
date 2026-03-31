const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');

const app = express();
const PORT = 3000;

// Создаём папки если не существуют
if (!fs.existsSync('./uploads')) fs.mkdirSync('./uploads');
if (!fs.existsSync('./data')) fs.mkdirSync('./data');

// База данных в JSON файле
const DB_PATH = './data/videos.json';
if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify([]));
}

function getVideos() {
    const data = fs.readFileSync(DB_PATH, 'utf-8');
    return JSON.parse(data);
}

function saveVideos(videos) {
    fs.writeFileSync(DB_PATH, JSON.stringify(videos, null, 2));
}

// Настройка multer для загрузки видео
const storage = multer.diskStorage({
    destination: (req, file, cb) => {
        cb(null, './uploads');
    },
    filename: (req, file, cb) => {
        const uniqueName = uuidv4() + path.extname(file.originalname);
        cb(null, uniqueName);
    }
});

const upload = multer({
    storage: storage,
    limits: { fileSize: 500 * 1024 * 1024 }, // 500MB макс
    fileFilter: (req, file, cb) => {
        const allowedTypes = /mp4|webm|ogg|mov|avi|mkv/;
        const extname = allowedTypes.test(path.extname(file.originalname).toLowerCase());
        const mimetype = file.mimetype.startsWith('video/');
        if (extname || mimetype) {
            return cb(null, true);
        }
        cb(new Error('Только видеофайлы разрешены!'));
    }
});

// Middleware
app.use(express.json());
app.use(express.static('public'));
app.use('/uploads', express.static('uploads'));

// API: Получить все видео (недавние первые)
app.get('/api/videos', (req, res) => {
    const videos = getVideos();
    // Сортировка по дате — новые первые
    videos.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(videos);
});

// API: Получить одно видео
app.get('/api/videos/:id', (req, res) => {
    const videos = getVideos();
    const video = videos.find(v => v.id === req.params.id);
    if (!video) return res.status(404).json({ error: 'Видео не найдено' });
    
    // Увеличиваем просмотры
    video.views = (video.views || 0) + 1;
    saveVideos(videos);
    
    res.json(video);
});

// API: Загрузить видео
app.post('/api/upload', upload.single('video'), (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'Видеофайл обязателен' });
    }

    const { title, description, author } = req.body;

    if (!title || title.trim() === '') {
        // Удаляем загруженный файл
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'Название видео обязательно' });
    }

    const videos = getVideos();

    const newVideo = {
        id: uuidv4(),
        title: title.trim(),
        description: description ? description.trim() : '',
        author: author && author.trim() !== '' ? author.trim() : 'Аноним',
        filename: req.file.filename,
        originalName: req.file.originalname,
        size: req.file.size,
        views: 0,
        likes: 0,
        dislikes: 0,
        likedBy: [],
        dislikedBy: [],
        comments: [],
        createdAt: new Date().toISOString()
    };

    videos.push(newVideo);
    saveVideos(videos);

    res.json({ success: true, video: newVideo });
});

// API: Лайк
app.post('/api/videos/:id/like', (req, res) => {
    const videos = getVideos();
    const video = videos.find(v => v.id === req.params.id);
    if (!video) return res.status(404).json({ error: 'Видео не найдено' });

    const { visitorId } = req.body;

    // Убираем из дизлайков если был
    if (video.dislikedBy && video.dislikedBy.includes(visitorId)) {
        video.dislikedBy = video.dislikedBy.filter(id => id !== visitorId);
        video.dislikes = Math.max(0, video.dislikes - 1);
    }

    // Переключаем лайк
    if (video.likedBy && video.likedBy.includes(visitorId)) {
        video.likedBy = video.likedBy.filter(id => id !== visitorId);
        video.likes = Math.max(0, video.likes - 1);
    } else {
        if (!video.likedBy) video.likedBy = [];
        video.likedBy.push(visitorId);
        video.likes += 1;
    }

    saveVideos(videos);
    res.json({ likes: video.likes, dislikes: video.dislikes });
});

// API: Дизлайк
app.post('/api/videos/:id/dislike', (req, res) => {
    const videos = getVideos();
    const video = videos.find(v => v.id === req.params.id);
    if (!video) return res.status(404).json({ error: 'Видео не найдено' });

    const { visitorId } = req.body;

    // Убираем из лайков если был
    if (video.likedBy && video.likedBy.includes(visitorId)) {
        video.likedBy = video.likedBy.filter(id => id !== visitorId);
        video.likes = Math.max(0, video.likes - 1);
    }

    // Переключаем дизлайк
    if (video.dislikedBy && video.dislikedBy.includes(visitorId)) {
        video.dislikedBy = video.dislikedBy.filter(id => id !== visitorId);
        video.dislikes = Math.max(0, video.dislikes - 1);
    } else {
        if (!video.dislikedBy) video.dislikedBy = [];
        video.dislikedBy.push(visitorId);
        video.dislikes += 1;
    }

    saveVideos(videos);
    res.json({ likes: video.likes, dislikes: video.dislikes });
});

// API: Добавить комментарий
app.post('/api/videos/:id/comment', (req, res) => {
    const videos = getVideos();
    const video = videos.find(v => v.id === req.params.id);
    if (!video) return res.status(404).json({ error: 'Видео не найдено' });

    const { nickname, text } = req.body;

    if (!text || text.trim() === '') {
        return res.status(400).json({ error: 'Комментарий не может быть пустым' });
    }

    const comment = {
        id: uuidv4(),
        nickname: nickname && nickname.trim() !== '' ? nickname.trim() : 'Аноним',
        text: text.trim(),
        createdAt: new Date().toISOString()
    };

    if (!video.comments) video.comments = [];
    video.comments.push(comment);
    saveVideos(videos);

    res.json({ success: true, comment });
});

// API: Поиск видео
app.get('/api/search', (req, res) => {
    const query = (req.query.q || '').toLowerCase().trim();
    if (!query) return res.json([]);

    const videos = getVideos();
    const results = videos.filter(v =>
        v.title.toLowerCase().includes(query) ||
        v.description.toLowerCase().includes(query) ||
        v.author.toLowerCase().includes(query)
    );
    results.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    res.json(results);
});

// Обработка ошибок multer
app.use((err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({ error: 'Файл слишком большой. Максимум 500MB.' });
        }
        return res.status(400).json({ error: err.message });
    }
    if (err) {
        return res.status(400).json({ error: err.message });
    }
    next();
});

app.listen(PORT, () => {
    console.log(`🎬 MeTube запущен на http://localhost:${PORT}`);
});
