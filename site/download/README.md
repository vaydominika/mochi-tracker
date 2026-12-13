# Mochi download page

A small static page for downloading the desktop app. It has no build step: copy this folder to the server as it is.

- `index.html`: the page (styles and script inside)
- `mochi.svg`: the tab icon
- `fonts/`: Fredoka and Nunito (SIL Open Font License, see the `OFL-*.txt` files)

It fills a 1920×1080 screen without scrolling, and becomes one scrolling column on phones and narrow windows. Light or dark follows the visitor's device.

## Where the downloads come from

Every button first links to the latest release page on GitHub, which always works. When the page opens it asks GitHub for the newest **published** release and points each button straight at its file (`.exe`, `.dmg`, `.AppImage`, `.deb`), and shows the version. So nothing here changes when a new version comes out. Draft releases are not seen until you press **Publish release** on GitHub.

The visitor's system (Windows, macOS or Linux) is guessed from the browser, and its card moves to the top with a filled button. Phones get a note that Mochi works in the browser instead.

To point the page at another repository or Mochi address, change `repository` and `appAddress` at the top of the script in `index.html`.

## Putting it on the VPS

Copy the folder, for example to `/var/www/mochi-download`:

```bash
rsync -a site/download/ user@your-vps:/var/www/mochi-download/
```

With Caddy, either give it its own address:

```
get.mochi.vay.hu {
	root * /var/www/mochi-download
	file_server
}
```

or serve it at `/download` beside the Mochi server:

```
mochi.vay.hu {
	redir /download /download/
	handle_path /download/* {
		root * /var/www/mochi-download
		file_server
	}
	reverse_proxy 127.0.0.1:3000
}
```

To look at it on your own computer: `npx serve site/download` (or `python -m http.server -d site/download`).
