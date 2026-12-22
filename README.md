# Outliner

A self-hosted outline editor for shared notes. Paste a Markdown list, rearrange a branch with the keyboard and send someone a read-only link.

[Try the editor](https://glasgowm148.github.io/Outliner/) · [Resolve an edit conflict](https://glasgowm148.github.io/Outliner/conflict.html) · [Watch the demo (11s)](https://glasgowm148.github.io/Outliner/conflict.html#recording) · [Run locally](#quick-start)

The demo opens a workshop plan without a sign-in. Double-click a row or choose **Edit** in its menu. Press Tab on a selected row to indent it, or collapse a branch to hide its children. Reload to reset the list. [Keyboard shortcuts](docs/USAGE.md#keyboard-shortcuts) · [Mobile view](docs/assets/mobile.png)

[![Library workshop outline with a nested reading list and colour-coded tasks](docs/assets/editor.png)](https://glasgowm148.github.io/Outliner/)

## When two people edit a list

Sam changes the key collection time to 5.30 pm. You add the name of the person holding the keys. Both edits affect the same row, so Outliner shows both versions. **Copy local below** keeps both lines. Edits to different rows can save independently.

[![Outliner showing the two versions and three ways to resolve the conflict](docs/assets/conflict.png)](https://glasgowm148.github.io/Outliner/conflict.html#recording)

What if you change the chair count twice while your screen still shows Sam’s old time? [The third save](docs/THREE-SAVES.md) walks through a bug that only appeared after both edits had succeeded. Run [the two-session test](tests/three-saves.mjs) with `npm run test:smoke` or choose **Different rows** in the local [interactive replay](demo/conflict.html).

## Quick Start

From the repository root, run the app with Node.js 24.3 or later. The server uses Node’s built-in SQLite support. Only the browser tests need npm packages.

```sh
node server.js
```

Open [127.0.0.1:4310](http://127.0.0.1:4310), create a local account and paste this into an empty row.

```markdown
- Set up the room
  - Collect keys at 5 pm
  - Put out 12 chairs
  - Check the projector
```

Collapse the first row to hide all three tasks. Expand it, create a named checkpoint, change the time and open the list history to preview the earlier version.

On Ubuntu, `sudo ./setup.sh --domain outliner.example.com --email you@example.com` installs the app as a systemd service with Nginx, HTTPS, and daily SQLite backups.

## More features

Share a list with viewers or editors, or send a read-only public link. Search across lists, undo local changes, export a list as Markdown or back up the whole database as JSON.

## Docs

- [Usage](docs/USAGE.md) covers shortcuts, settings and import/export.
- [Deployment](docs/DEPLOYMENT.md) covers hosting, authentication and backups.
- [Architecture](docs/ARCHITECTURE.md) explains storage, collaboration and current limits.
- [Contributing](CONTRIBUTING.md) and [security reporting](SECURITY.md)

## Development

```sh
npm ci
npx playwright install chromium
npm run check
```

Build the [static demo](docs/ARCHITECTURE.md#static-demo) with `npm run build:demo`. `npm run screenshots` uses a temporary SQLite database to record the conflict and capture desktop and mobile screenshots. The files go in `output/playwright/`.

## License

[MIT](LICENSE)
