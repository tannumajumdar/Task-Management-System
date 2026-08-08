/* UI behaviour: theme, toasts, shortcuts, small form niceties. */

(function () {
    'use strict';

    /* ---- Theme ------------------------------------------------- */
    var root = document.documentElement;

    function setTheme(theme) {
        root.setAttribute('data-theme', theme);
        try { localStorage.setItem('theme', theme); } catch (e) { /* private mode */ }
        document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
            btn.setAttribute('aria-label', theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme');
            btn.querySelector('[data-icon-sun]').hidden = theme !== 'dark';
            btn.querySelector('[data-icon-moon]').hidden = theme === 'dark';
        });
    }

    document.querySelectorAll('[data-theme-toggle]').forEach(function (btn) {
        btn.addEventListener('click', function () {
            setTheme(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark');
        });
    });
    setTheme(root.getAttribute('data-theme') || 'light');

    /* ---- Toast ------------------------------------------------- */
    var toast = document.querySelector('.toast');
    if (toast) {
        setTimeout(function () {
            toast.classList.add('is-hiding');
            setTimeout(function () { toast.remove(); }, 260);
        }, 2800);

        // Drop ?msg= so a refresh doesn't replay the message.
        if (window.history.replaceState && location.search.indexOf('msg=') > -1) {
            var params = new URLSearchParams(location.search);
            params.delete('msg');
            var qs = params.toString();
            history.replaceState({}, '', location.pathname + (qs ? '?' + qs : ''));
        }
    }

    /* ---- Search: submit as you type ---------------------------- */
    var search = document.querySelector('[data-search]');
    if (search) {
        var timer;
        search.addEventListener('input', function () {
            clearTimeout(timer);
            timer = setTimeout(function () { search.form.requestSubmit(); }, 350);
        });
    }

    /* ---- Confirm destructive actions --------------------------- */
    document.querySelectorAll('[data-confirm]').forEach(function (form) {
        form.addEventListener('submit', function (e) {
            if (!window.confirm(form.getAttribute('data-confirm'))) e.preventDefault();
        });
    });

    /* ---- Textarea autosize + character counter ----------------- */
    document.querySelectorAll('[data-autosize]').forEach(function (el) {
        function resize() {
            el.style.height = 'auto';
            el.style.height = Math.min(el.scrollHeight, 420) + 'px';
        }
        el.addEventListener('input', resize);
        resize();
    });

    document.querySelectorAll('[data-counter-for]').forEach(function (out) {
        var input = document.getElementById(out.getAttribute('data-counter-for'));
        if (!input) return;
        function update() { out.textContent = input.value.length + ' characters'; }
        input.addEventListener('input', update);
        update();
    });

    /* ---- Keyboard shortcuts ------------------------------------ */
    document.addEventListener('keydown', function (e) {
        var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);

        if (e.key === 'Escape' && typing) { document.activeElement.blur(); return; }
        if (typing || e.ctrlKey || e.metaKey || e.altKey) return;

        if (e.key === '/') {
            var box = document.querySelector('[data-search]');
            if (box) { e.preventDefault(); box.focus(); box.select(); }
        }
        if (e.key === 'n') {
            var title = document.querySelector('[data-new-task]');
            if (title) { e.preventDefault(); title.focus(); }
        }
        if (e.key === 't') {
            var toggle = document.querySelector('[data-theme-toggle]');
            if (toggle) { e.preventDefault(); toggle.click(); }
        }
    });
})();
