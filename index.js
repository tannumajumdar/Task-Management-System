const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();

app.set('view engine', 'ejs');
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// Home Route
app.get('/', (req, res) => {
    const filesDir = path.join(__dirname, 'files');
    let tasks = [];

    if (!fs.existsSync(filesDir)) {
        fs.mkdirSync(filesDir);
        return res.render('index', { files: [] });
    }

    const filenames = fs.readdirSync(filesDir);

    filenames.forEach(filename => {
        const filePath = path.join(filesDir, filename);
        const fileContent = fs.readFileSync(filePath, 'utf-8');
        
        let taskName = filename.replace('.txt', '').replace(/_/g, ' ');

        tasks.push({
            task: taskName,
            description: fileContent,
            filename: filename // IMP: Ab hum filename bhi bhejenge taaki edit button use kar sakein
        });
    });

    res.render('index', { files: tasks });
});

// Create Task
app.post('/create', (req, res) => {
    const { task, description } = req.body;
    const filesDir = path.join(__dirname, 'files');

    if (!fs.existsSync(filesDir)) {
        fs.mkdirSync(filesDir);
    }

    const cleanTaskName = task.trim().replace(/\s+/g, '_').replace(/[^\w\s]/gi, '');
    const fileName = cleanTaskName + '.txt';

    fs.writeFile(path.join(filesDir, fileName), description, (err) => {
        if (err) console.log(err);
        res.redirect('/');
    });
});

// Delete All
app.get('/delete-all', (req, res) => {
    const filesDir = path.join(__dirname, 'files');
    if (fs.existsSync(filesDir)) {
        const filenames = fs.readdirSync(filesDir);
        filenames.forEach(filename => {
            fs.unlinkSync(path.join(filesDir, filename));
        });
    }
    res.redirect('/');
});

// --- NEW CODE: EDIT ROUTE (Page dikhane ke liye) ---
app.get('/edit/:filename', (req, res) => {
    const filename = req.params.filename;
    // URL se underscores wapas spaces mein convert karke form mein dikhayeinge
    const taskName = filename.replace('.txt', '').replace(/_/g, ' ');
    
    res.render('edit', { filename: filename, currentName: taskName });
});

// --- NEW CODE: RENAME ROUTE (File rename karne ke liye) ---
app.post('/rename', (req, res) => {
    const { oldFilename, newName } = req.body;
    const filesDir = path.join(__dirname, 'files');

    const oldPath = path.join(filesDir, oldFilename);

    // Nayi naam ko sanitize karo (spaces ko underscore, extension .txt)
    const cleanNewName = newName.trim().replace(/\s+/g, '_').replace(/[^\w\s]/gi, '') + '.txt';
    const newPath = path.join(filesDir, cleanNewName);

    // fs.rename function se file ka naam badlo
    fs.rename(oldPath, newPath, (err) => {
        if (err) {
            console.log("Error renaming file:", err);
        } else {
            console.log(`File renamed from ${oldFilename} to ${cleanNewName}`);
        }
        res.redirect('/');
    });
});

app.listen(3000, () => {
    console.log('Server running on http://localhost:3000');
});