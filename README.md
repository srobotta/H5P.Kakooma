# Kakooma

Published by Stephan Robotta under the [CC BY 4.0 licence](https://creativecommons.org/licenses/by/4.0/).

A single-page to play Kakooma, a game invented by Greg Tang.

This repo contains a downloadable H5P version and a stand alone app that runs entirely in the browser with plain
JavaScript. No framework, no build step — a web server just serves the files.

## Files

- `index.html`: the page markup
- `build-kakooma.py`: the build script to create a new H5P package from the source files.
- `H5P.Kakooma`: the folder with all the files that are required for building the H5P package.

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

Copy `index.html` and folder `H5P.Kakooma` to any static host (Nginx, Apache, GitHub Pages, S3, Netlify, …).
No Node.js, PHP or other scripting language is required.

## Preview

This single web app can be view directly at github:
https://htmlpreview.github.io/?https://github.com/srobotta/H5P.Kakooma/blob/master/index.html

## Notes

The code was originally created with the help of AI as a stand alone node
application and later transformed into a single page web application.
