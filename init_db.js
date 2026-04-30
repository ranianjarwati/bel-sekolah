const mysql = require('mysql2/promise');

async function initializeDatabase() {
    try {
        // Connect to MySQL server without database selected to create it if it doesn't exist
        const connection = await mysql.createConnection({
            host: 'localhost',
            user: 'root',
            password: ''
        });

        console.log('Connected to MySQL server.');

        // Create Database
        await connection.query('CREATE DATABASE IF NOT EXISTS rani_bell_db');
        console.log('Database "rani_bell_db" created or already exists.');

        // Switch to the database
        await connection.query('USE rani_bell_db');

        // Create Sounds table
        await connection.query(`
            CREATE TABLE IF NOT EXISTS sounds (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                file_name VARCHAR(255) NOT NULL,
                mime_type VARCHAR(100) NOT NULL,
                path VARCHAR(255) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        `);
        console.log('Table "sounds" created or already exists.');

        // Create Schedules table
        await connection.query(`
            CREATE TABLE IF NOT EXISTS schedules (
                id INT AUTO_INCREMENT PRIMARY KEY,
                name VARCHAR(255) NOT NULL,
                day VARCHAR(20) NOT NULL,
                time VARCHAR(10) NOT NULL,
                sound_id INT,
                enabled BOOLEAN DEFAULT TRUE,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (sound_id) REFERENCES sounds(id) ON DELETE SET NULL
            )
        `);
        console.log('Table "schedules" created or already exists.');

        // Create Settings table
        await connection.query(`
            CREATE TABLE IF NOT EXISTS settings (
                setting_key VARCHAR(50) PRIMARY KEY,
                setting_value VARCHAR(255) NOT NULL
            )
        `);
        console.log('Table "settings" created or already exists.');

        // Insert default settings if they don't exist
        await connection.query(`
            INSERT IGNORE INTO settings (setting_key, setting_value) VALUES 
            ('volume', '100'),
            ('emergency_sound_id', '')
        `);
        console.log('Default settings inserted.');

        await connection.end();
        console.log('Database initialization completed successfully.');
    } catch (error) {
        console.error('Error initializing database:', error);
        process.exit(1);
    }
}

initializeDatabase();
