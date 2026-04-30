const express = require('express');
const mysql = require('mysql2/promise');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Serve static files (HTML, CSS, JS) from the current directory
app.use(express.static(__dirname));

// Serve uploaded files
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Database connection pool
const pool = mysql.createPool({
    host: 'localhost',
    user: 'root',
    password: '',
    database: 'rani_bell_db',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Multer Configuration for Audio Uploads
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        cb(null, 'uploads/');
    },
    filename: function (req, file, cb) {
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, uniqueSuffix + path.extname(file.originalname));
    }
});

const upload = multer({ 
    storage: storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
    fileFilter: (req, file, cb) => {
        if (file.mimetype.startsWith('audio/')) {
            cb(null, true);
        } else {
            cb(new Error('Only audio files are allowed!'));
        }
    }
});

// ==========================================
// API ROUTES
// ==========================================

// --- Schedules ---
app.get('/api/schedules', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM schedules');
        // Convert integer boolean back to true/false for frontend consistency
        const mappedRows = rows.map(r => ({ ...r, enabled: r.enabled === 1 }));
        res.json(mappedRows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
    }
});

app.post('/api/schedules', async (req, res) => {
    const { name, day, time, soundId, enabled } = req.body;
    try {
        const [result] = await pool.query(
            'INSERT INTO schedules (name, day, time, sound_id, enabled) VALUES (?, ?, ?, ?, ?)',
            [name, day, time, soundId, enabled ? 1 : 0]
        );
        res.status(201).json({ id: result.insertId, name, day, time, sound_id: soundId, enabled });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
    }
});

app.put('/api/schedules/:id', async (req, res) => {
    const { id } = req.params;
    const { name, day, time, soundId, enabled } = req.body;
    try {
        await pool.query(
            'UPDATE schedules SET name = ?, day = ?, time = ?, sound_id = ?, enabled = ? WHERE id = ?',
            [name, day, time, soundId, enabled ? 1 : 0, id]
        );
        res.json({ message: 'Schedule updated successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
    }
});

app.delete('/api/schedules/:id', async (req, res) => {
    const { id } = req.params;
    try {
        await pool.query('DELETE FROM schedules WHERE id = ?', [id]);
        res.json({ message: 'Schedule deleted successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
    }
});

// --- Sounds ---
app.get('/api/sounds', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM sounds');
        res.json(rows);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
    }
});

app.post('/api/sounds', upload.single('soundFile'), async (req, res) => {
    if (!req.file) {
        return res.status(400).json({ error: 'No file uploaded' });
    }
    
    const { name } = req.body;
    if (!name) {
        // Remove file if name is missing
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'Name is required' });
    }

    try {
        const [result] = await pool.query(
            'INSERT INTO sounds (name, file_name, mime_type, path) VALUES (?, ?, ?, ?)',
            [name, req.file.originalname, req.file.mimetype, req.file.filename]
        );
        
        res.status(201).json({
            id: result.insertId,
            name,
            file_name: req.file.originalname,
            mime_type: req.file.mimetype,
            path: req.file.filename
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
    }
});

app.delete('/api/sounds/:id', async (req, res) => {
    const { id } = req.params;
    try {
        // Check if sound is used by any schedule
        const [schedules] = await pool.query('SELECT id FROM schedules WHERE sound_id = ?', [id]);
        if (schedules.length > 0) {
            return res.status(400).json({ error: 'Sound is currently used in a schedule' });
        }

        // Get sound details to delete file
        const [sounds] = await pool.query('SELECT path FROM sounds WHERE id = ?', [id]);
        if (sounds.length > 0) {
            const filePath = path.join(__dirname, 'uploads', sounds[0].path);
            if (fs.existsSync(filePath)) {
                fs.unlinkSync(filePath);
            }
        }

        await pool.query('DELETE FROM sounds WHERE id = ?', [id]);
        res.json({ message: 'Sound deleted successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
    }
});

// --- Settings ---
app.get('/api/settings', async (req, res) => {
    try {
        const [rows] = await pool.query('SELECT * FROM settings');
        const settings = {};
        rows.forEach(row => {
            settings[row.setting_key] = row.setting_value;
        });
        res.json(settings);
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
    }
});

app.post('/api/settings', async (req, res) => {
    const { key, value } = req.body;
    try {
        await pool.query(
            'INSERT INTO settings (setting_key, setting_value) VALUES (?, ?) ON DUPLICATE KEY UPDATE setting_value = ?',
            [key, value, value]
        );
        res.json({ message: 'Setting saved successfully' });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Database error' });
    }
});

// Start server
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
