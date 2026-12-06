# Periodic table of the elements

Published by Stephan Robotta under the [CC BY 4.0 licence](https://creativecommons.org/licenses/by/4.0/).

A single-page to play Kakooma, a game invented by Greg Tang that runs entirely in the browser with plain
JavaScript. No framework, no build step — a web server just serves the files.

## Files

- `index.html` — the page markup
- `styles.css` — all styling (plain CSS)
- `app.js` — rendering, search, and interactivity

## Run locally

Any static file server works. For example:

```bash
python3 -m http.server 8000
```
or
```
php -S localhost:8000
```

Then open http://localhost:8000/ in your browser. You can also just open
`index.html` directly from disk (might not work at some browsers).

## Deploy

Copy `index.html`, `styles.css`, `app.js`, and `elements.js` to any static
host (Nginx, Apache, GitHub Pages, S3, Netlify, …). No Node.js, PHP or other
scripting language is required.

## Preview

This single web app can be view directly at github:
https://htmlpreview.github.io/?https://github.com/srobotta/pse/blob/master/index.html

## Notes

The code was originally created with the help of AI as a stand alone node
application and later transformed into a single page web application.
