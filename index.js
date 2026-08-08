const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const FILES_DIR = path.join(__dirname, 'files');
const META_FILE = path.join(FILES_DIR, '.meta.json');

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// View helpers available to every template.
app.locals.timeAgo = function (ms) {
    const seconds = Math.max(1, Math.round((Date.now() - ms) / 1000));
    // [divisor, unit the value becomes after dividing]
    const steps = [
        [60, 'minute'],
        [60, 'hour'],
        [24, 'day'],
        [7, 'week'],
        [4.35, 'month'],
        [12, 'year']
    ];

    let value = seconds;
    let unit = 'second';
    for (const [size, name] of steps) {
        if (value < size) break;
        value = value / size;
        unit = name;
    }
    value = Math.floor(value);

    if (unit === 'second' && value < 45) return 'just now';
    return `${value} ${unit}${value === 1 ? '' : 's'} ago`;
};

app.locals.formatDate = function (ms) {
    return new Date(ms).toLocaleString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

/* ------------------------------------------------------------------ */
/* Storage helpers                                                     */
/* ------------------------------------------------------------------ */

// Tasks live as plain .txt files inside /files (the file name is the title,
// the content is the description). Everything a text file can't hold —
// done state, priority, timestamps — lives in files/.meta.json keyed by
// filename, so old plain .txt files keep working as-is.

function ensureFilesDir() {
    if (!fs.existsSync(FILES_DIR)) fs.mkdirSync(FILES_DIR, { recursive: true });
}

function readMeta() {
    try {
        return JSON.parse(fs.readFileSync(META_FILE, 'utf-8'));
    } catch {
        return {};
    }
}

function writeMeta(meta) {
    ensureFilesDir();
    fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2));
}

function updateMeta(filename, patch) {
    const meta = readMeta();
    meta[filename] = { ...(meta[filename] || {}), ...patch };
    writeMeta(meta);
}

// Turns a user supplied title into a safe file name.
function toFileName(title) {
    const clean = String(title || '')
        .trim()
        .replace(/[^\w\s-]/g, '')   // drop punctuation that has no business in a name
        .replace(/\s+/g, '_')
        .slice(0, 80);
    return clean ? clean + '.txt' : '';
}

function toTitle(filename) {
    return filename.replace(/\.txt$/i, '').replace(/_/g, ' ');
}

// Rejects anything that isn't a plain .txt file directly inside /files.
// Without this, `/edit/..%2F..%2Findex.js` would happily walk out of the folder.
function safeFile(filename) {
    const name = path.basename(String(filename || ''));
    if (!name || name.startsWith('.') || !/\.txt$/i.test(name)) return null;
    const full = path.join(FILES_DIR, name);
    if (path.dirname(full) !== FILES_DIR) return null;
    return { name, full };
}

function readTasks() {
    ensureFilesDir();
    const meta = readMeta();

    return fs
        .readdirSync(FILES_DIR)
        .filter(name => /\.txt$/i.test(name) && !name.startsWith('.'))
        .map(name => {
            const full = path.join(FILES_DIR, name);
            const stat = fs.statSync(full);
            const info = meta[name] || {};
            const description = fs.readFileSync(full, 'utf-8');

            return {
                filename: name,
                task: toTitle(name),
                description,
                done: Boolean(info.done),
                priority: info.priority || 'normal',
                createdAt: info.createdAt || stat.birthtimeMs || stat.mtimeMs,
                updatedAt: info.updatedAt || stat.mtimeMs,
                size: stat.size,
                words: description.trim() ? description.trim().split(/\s+/).length : 0
            };
        });
}

const PRIORITY_RANK = { high: 0, normal: 1, low: 2 };

function applyView(tasks, { q, filter, sort }) {
    let out = tasks;

    if (q) {
        const needle = q.toLowerCase();
        out = out.filter(
            t =>
                t.task.toLowerCase().includes(needle) ||
                t.description.toLowerCase().includes(needle)
        );
    }

    if (filter === 'active') out = out.filter(t => !t.done);
    if (filter === 'done') out = out.filter(t => t.done);

    const sorters = {
        updated: (a, b) => b.updatedAt - a.updatedAt,
        created: (a, b) => b.createdAt - a.createdAt,
        title: (a, b) => a.task.localeCompare(b.task),
        priority: (a, b) =>
            PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.updatedAt - a.updatedAt
    };

    return [...out].sort(sorters[sort] || sorters.updated);
}

// Flash messages without a session store: a short code in the query string.
const FLASHES = {
    created: ['ok', 'Task created.'],
    updated: ['ok', 'Task updated.'],
    deleted: ['ok', 'Task deleted.'],
    cleared: ['ok', 'All tasks deleted.'],
    exists: ['error', 'A task with that name already exists.'],
    invalid: ['error', 'Please enter a valid task name.'],
    missing: ['error', 'That task no longer exists.']
};

function flashFrom(query) {
    const entry = FLASHES[query.msg];
    return entry ? { type: entry[0], text: entry[1] } : null;
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

app.get('/', (req, res) => {
    const all = readTasks();
    const view = {
        q: (req.query.q || '').trim(),
        filter: ['all', 'active', 'done'].includes(req.query.filter) ? req.query.filter : 'all',
        sort: ['updated', 'created', 'title', 'priority'].includes(req.query.sort)
            ? req.query.sort
            : 'updated'
    };

    res.render('index', {
        files: applyView(all, view),
        view,
        stats: {
            total: all.length,
            done: all.filter(t => t.done).length,
            active: all.filter(t => !t.done).length,
            high: all.filter(t => t.priority === 'high' && !t.done).length
        },
        flash: flashFrom(req.query)
    });
});

app.post('/create', (req, res) => {
    const { task, description, priority } = req.body;
    const fileName = toFileName(task);
    if (!fileName) return res.redirect('/?msg=invalid');

    ensureFilesDir();
    const target = path.join(FILES_DIR, fileName);
    if (fs.existsSync(target)) return res.redirect('/?msg=exists');

    fs.writeFileSync(target, description || '');
    const now = Date.now();
    updateMeta(fileName, {
        done: false,
        priority: ['low', 'normal', 'high'].includes(priority) ? priority : 'normal',
        createdAt: now,
        updatedAt: now
    });

    res.redirect('/?msg=created');
});

app.get('/task/:filename', (req, res, next) => {
    const file = safeFile(req.params.filename);
    if (!file || !fs.existsSync(file.full)) return next();

    const task = readTasks().find(t => t.filename === file.name);
    if (!task) return next();

    res.render('task', { task });
});

app.get('/edit/:filename', (req, res, next) => {
    const file = safeFile(req.params.filename);
    if (!file || !fs.existsSync(file.full)) return next();

    const task = readTasks().find(t => t.filename === file.name);
    if (!task) return next();

    res.render('edit', { task, filename: task.filename, currentName: task.task });
});

// Handles title, description and priority in one submit.
function handleEdit(originalName, req, res) {
    const file = safeFile(originalName);
    if (!file || !fs.existsSync(file.full)) return res.redirect('/?msg=missing');

    const { newName, description, priority } = req.body;
    const newFileName = toFileName(newName);
    if (!newFileName) return res.redirect('/?msg=invalid');

    if (newFileName !== file.name && fs.existsSync(path.join(FILES_DIR, newFileName))) {
        return res.redirect('/?msg=exists');
    }

    // A form that submits no description (the old rename form) must not wipe it.
    if (description !== undefined) fs.writeFileSync(file.full, description);

    const meta = readMeta();
    const info = meta[file.name] || {};

    if (newFileName !== file.name) {
        fs.renameSync(file.full, path.join(FILES_DIR, newFileName));
        delete meta[file.name];
    }

    meta[newFileName] = {
        ...info,
        priority: ['low', 'normal', 'high'].includes(priority) ? priority : info.priority || 'normal',
        createdAt: info.createdAt || Date.now(),
        updatedAt: Date.now()
    };
    writeMeta(meta);

    res.redirect('/?msg=updated');
}

app.post('/edit/:filename', (req, res) => handleEdit(req.params.filename, req, res));

// Kept so the old rename form keeps working.
app.post('/rename', (req, res) => handleEdit(req.body.oldFilename, req, res));

app.post('/toggle/:filename', (req, res) => {
    const file = safeFile(req.params.filename);
    if (!file || !fs.existsSync(file.full)) return res.redirect('/?msg=missing');

    const meta = readMeta();
    const info = meta[file.name] || {};
    updateMeta(file.name, { done: !info.done, updatedAt: Date.now() });

    res.redirect(req.get('referer') || '/');
});

app.post('/delete/:filename', (req, res) => {
    const file = safeFile(req.params.filename);
    if (!file || !fs.existsSync(file.full)) return res.redirect('/?msg=missing');

    fs.unlinkSync(file.full);
    const meta = readMeta();
    delete meta[file.name];
    writeMeta(meta);

    res.redirect('/?msg=deleted');
});

app.post('/delete-all', (req, res) => {
    ensureFilesDir();
    fs.readdirSync(FILES_DIR)
        .filter(name => /\.txt$/i.test(name) && !name.startsWith('.'))
        .forEach(name => fs.unlinkSync(path.join(FILES_DIR, name)));
    writeMeta({});

    res.redirect('/?msg=cleared');
});

app.get('/download/:filename', (req, res, next) => {
    const file = safeFile(req.params.filename);
    if (!file || !fs.existsSync(file.full)) return next();
    res.download(file.full);
});

// Small JSON API — handy for testing the routes with curl or fetch.
app.get('/api/tasks', (req, res) => {
    res.json(
        applyView(readTasks(), {
            q: (req.query.q || '').trim(),
            filter: req.query.filter,
            sort: req.query.sort
        })
    );
});

app.use((req, res) => {
    res.status(404).render('404');
});

app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
});
