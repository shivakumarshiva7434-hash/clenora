import os
import re

frontend_dir = r'C:\Users\Shiva kumar\OneDrive\Desktop\house keeping\frontend'

SUPABASE_CDN = '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>'

FIREBASE_PATTERNS = [
    r'<script src="https://www\.gstatic\.com/firebasejs/[^"]+/firebase-app-compat\.js"></script>',
    r'<script src="https://www\.gstatic\.com/firebasejs/[^"]+/firebase-auth-compat\.js"></script>',
    r'<script src="https://www\.gstatic\.com/firebasejs/[^"]+/firebase-firestore-compat\.js"></script>',
    r'<script src="https://www\.gstatic\.com/firebasejs/[^"]+/firebase-analytics-compat\.js"></script>',
    r'<script src="https://www\.gstatic\.com/firebasejs/[^"]+/firebase-storage-compat\.js"></script>',
]

count = 0
for root, dirs, files in os.walk(frontend_dir):
    # Skip dist folder
    dirs[:] = [d for d in dirs if d != 'dist']

    for fname in files:
        if not fname.endswith('.html'):
            continue
        fpath = os.path.join(root, fname)
        with open(fpath, 'r', encoding='utf-8', errors='replace') as f:
            content = f.read()

        # Skip already migrated files
        if 'supabase-client.js' in content:
            continue
        if 'firebase-config.js' not in content and 'firebasejs' not in content:
            continue

        original = content

        # Remove Firebase CDN script lines (with optional surrounding whitespace/newlines)
        for pattern in FIREBASE_PATTERNS:
            content = re.sub(r'[ \t]*' + pattern + r'[ \t]*\n?', '', content)

        # Determine depth for relative path
        rel = os.path.relpath(fpath, frontend_dir)
        depth = len(rel.split(os.sep)) - 1
        supabase_client_src = '../js/supabase-client.js' if depth > 0 else 'js/supabase-client.js'

        # Replace firebase-config.js script tag with supabase CDN + supabase-client.js
        def replace_config(m):
            indent = m.group(1)
            return (
                f'\n{indent}{SUPABASE_CDN}'
                f'\n{indent}<script src="{supabase_client_src}"></script>'
            )

        content = re.sub(
            r'([ \t]*)<script src="[^"]*firebase-config\.js"></script>',
            replace_config,
            content
        )

        if content != original:
            with open(fpath, 'w', encoding='utf-8') as f:
                f.write(content)
            count += 1
            print(f'Updated: {rel}')

print(f'\nTotal HTML files updated: {count}')
