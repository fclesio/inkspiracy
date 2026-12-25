# Static files only. Conversion happens in the visitor's browser.
FROM caddy:2-alpine
COPY LICENSE index.html style.css icon.svg *.js /srv/
COPY vendor /srv/vendor
USER nobody
EXPOSE 8080
CMD ["caddy", "file-server", "--root", "/srv", "--listen", ":8080"]
